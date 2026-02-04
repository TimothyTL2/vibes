import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 8080;
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DIST_DIR = join(__dirname, '..', 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Vibes room model: each room tracks visitors and their slider positions (0-100)
type RoomUser = {
  visitorId: string;
  position: number;
};

type Room = {
  users: Map<string, RoomUser>; // visitorId -> user state
};

const rooms = new Map<string, Room>();

function getOrCreateRoom(roomId: string): Room {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      users: new Map(),
    });
  }
  return rooms.get(roomId)!;
}

function getOrCreateUser(room: Room, visitorId: string): RoomUser {
  const existing = room.users.get(visitorId);
  if (existing) return existing;

  const user: RoomUser = {
    visitorId,
    position: 50, // start in the middle
  };
  room.users.set(visitorId, user);
  return user;
}

function broadcast(roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;

  // Only send anonymized positions to clients in this room
  const positions = Array.from(room.users.values()).map((u) => u.position);
  const message = JSON.stringify({ type: 'positions', positions });

  for (const [client, meta] of socketMeta.entries()) {
    if (meta.roomId !== roomId) continue;
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

// Create HTTP server to serve static files
const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  let filePath = join(DIST_DIR, url.pathname);

  // Default to index.html for SPA routing
  if (!extname(filePath)) {
    filePath = join(DIST_DIR, 'index.html');
  }

  if (existsSync(filePath)) {
    const ext = extname(filePath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(readFileSync(filePath));
  } else {
    // Fallback to index.html for client-side routing
    const indexPath = join(DIST_DIR, 'index.html');
    if (existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(readFileSync(indexPath));
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  }
});

const wss = new WebSocketServer({ server });

// Heartbeat interval (ms) to keep WebSocket connections alive
const HEARTBEAT_INTERVAL = 30000;

// Track which room/visitorId is associated with each WebSocket
const socketMeta = new Map<WebSocket, { roomId: string; visitorId: string }>();

function markAlive(this: WebSocket) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (this as any).isAlive = true;
}

wss.on('connection', (ws, req) => {
  // Mark connection as alive and listen for pong replies
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (ws as any).isAlive = true;
  ws.on('pong', markAlive);
  // Parse roomId from URL: /room/abc
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const match = url.pathname.match(/^(?:\/ws)?\/room\/([^/]+)$/);
  if (!match) {
    ws.close(1008, 'Invalid room URL');
    return;
  }

  const roomId = match[1];
  const room = getOrCreateRoom(roomId);

  console.log(`Connection to room: ${roomId}`);

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());

      switch (msg.type) {
        case 'join': {
          if (typeof msg.visitorId !== 'string') {
            console.warn('Join without valid visitorId');
            return;
          }

          const visitorId = msg.visitorId as string;
          socketMeta.set(ws, { roomId, visitorId });

          // Ensure user exists in the room with a default position
          getOrCreateUser(room, visitorId);

          console.log(`Visitor ${visitorId} joined room ${roomId}`);
          broadcast(roomId);
          break;
        }

        case 'update_position': {
          const meta = socketMeta.get(ws);
          if (!meta) return;

          const { visitorId } = meta;
          const position = Number(msg.position);
          if (!Number.isFinite(position)) return;

          const user = getOrCreateUser(room, visitorId);
          user.position = Math.max(0, Math.min(100, position));

          broadcast(roomId);
          break;
        }
      }
    } catch (err) {
      console.error('Error handling message:', err);
    }
  });

  ws.on('close', () => {
    const meta = socketMeta.get(ws);
    if (meta) {
      const { roomId: rId, visitorId } = meta;
      socketMeta.delete(ws);

      const r = rooms.get(rId);
      if (r) {
        // Remove the user from the room; if room is empty, delete it
        r.users.delete(visitorId);
        if (r.users.size === 0) {
          rooms.delete(rId);
          console.log(`Room ${rId} deleted (empty)`);
        } else {
          broadcast(rId);
        }
      }
    }
  });

  ws.on('error', (err) => {
    console.error('WebSocket error:', err);
  });
});

// Periodically ping clients to detect dead connections
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const socket = ws as any as { isAlive?: boolean };
    if (socket.isAlive === false) {
      ws.terminate();
      return;
    }

    socket.isAlive = false;
    try {
      ws.ping();
    } catch {
      // Ignore errors on ping; connection will be cleaned up on next run
    }
  });
}, HEARTBEAT_INTERVAL);

wss.on('close', () => {
  clearInterval(heartbeat);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});

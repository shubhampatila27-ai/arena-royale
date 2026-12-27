import express from 'express';
import http from 'http';
import path from 'path';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import { RoomManager, JoinProfile } from './roomManager.js';
import { GameId, RoomMode } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  pingInterval: 15000,
  pingTimeout: 10000,
});

const roomManager = new RoomManager(io);

// REST endpoints
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', version: '1.0.0', timestamp: Date.now() });
});

app.get('/api/leaderboard', (_req, res) => {
  res.json({ entries: roomManager.getLeaderboard() });
});

app.get('/api/room/:code', (req, res) => {
  const summary = roomManager.getRoomSummary(req.params.code);
  if (!summary) {
    res.status(404).json({ error: 'Room not found' });
    return;
  }
  res.json(summary);
});

// Socket.IO real-time multiplayer protocol
io.on('connection', (socket) => {
  socket.on(
    'room:create',
    (
      payload: {
        gameId: GameId;
        mode: RoomMode;
        maxPlayers: number;
        profile: JoinProfile;
        powerUpsEnabled?: boolean;
        ludoRulesMode?: 'royale' | 'classic';
      },
      ack?: (res: unknown) => void
    ) => {
      try {
        const state = roomManager.createRoom(socket, payload);
        ack?.({ ok: true, state, seatIndex: 0 });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to create room' });
      }
    }
  );

  socket.on(
    'room:join',
    (payload: { roomCode: string; profile: JoinProfile }, ack?: (res: unknown) => void) => {
      const res = roomManager.joinRoom(socket, payload.roomCode, payload.profile);
      ack?.(res);
    }
  );

  socket.on('room:start', (payload: { roomCode: string }) => {
    roomManager.startRoom(payload.roomCode);
  });

  socket.on('room:rematch', (payload: { roomCode: string }) => {
    roomManager.rematchRoom(payload.roomCode);
  });

  socket.on('room:leave', () => {
    roomManager.leaveRoom(socket);
  });

  socket.on('game:action', (action: Record<string, unknown>) => {
    roomManager.handleGameAction(socket, action);
  });

  socket.on('reaction:send', (payload: { kind: 'emoji' | 'nudge'; text: string }) => {
    roomManager.handleReaction(socket, payload);
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket);
  });
});

// Serve built Vite client bundle (dist/client relative to dist/server/server/index.js -> ../../client)
const clientDistDir = path.resolve(__dirname, '../../client');
app.use(express.static(clientDistDir));

// SPA fallback for /play/:roomCode and all frontend routes
app.get('*', (_req, res) => {
  res.sendFile(path.join(clientDistDir, 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE || process.env.RENDER || process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';

httpServer.listen(port, host, () => {
  console.log(`Arena Royale Server listening on http://localhost:${port}`);
});

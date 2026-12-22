import { createServer as createHttpServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { listPresets, type GameConfig } from '../config/load.js';
import type { ClientMessage, ServerMessage } from './protocol.js';
import {
  createRoom, getRoom, joinRoom, startGame, applyAction, claimSeat, setSettings,
  setOnline, view, armTimer, tick, dropEmptyRooms, say, rematch, extendTurn,
  nextBotMove, startSolo, type Room,
} from './rooms.js';
import { line } from '../engine/state.js';

type Conn = { ws: WebSocket; room: Room | null; seat: number };

/** How long a bot "thinks": long enough for the board to finish animating its last move. */
const BOT_DELAY_MS = Number(process.env.BOT_DELAY_MS ?? 1300);

export function createServer(presetsDir: string) {
  const presets = new Map<string, GameConfig>();
  for (const cfg of listPresets(presetsDir)) presets.set(cfg.name, cfg);
  if (presets.size === 0) throw new Error(`No presets found in ${presetsDir}`);

  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/presets', (_req, res) => {
    res.json([...presets.values()].map(c => ({
      name: c.name,
      board_title: c.rules.board_title,
      min_players: c.rules.min_players,
      max_players: c.rules.max_players,
    })));
  });

  app.post('/api/rooms', (req, res) => {
    const cfg = presets.get(String(req.body?.preset ?? ''));
    if (!cfg) { res.status(400).json({ error: 'Unknown preset.' }); return; }
    const room = createRoom(cfg);
    if (req.body?.solo === true) room.solo = true;
    res.json({ code: room.code });
  });

  const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  app.use(express.static(webRoot));
  app.get('*', (_req, res) => res.sendFile(join(webRoot, 'index.html')));

  const server = createHttpServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const conns = new Set<Conn>();

  const send = (ws: WebSocket, msg: ServerMessage) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  };

  const broadcast = (room: Room, fx = room.lastFx) => {
    const msg: ServerMessage = { t: 'room', room: view(room), fx };
    for (const c of conns) if (c.room === room) send(c.ws, msg);
    wakeBots(room);
  };

  const botTimers = new Map<Room, NodeJS.Timeout>();
  /** Every change ends in a broadcast, which calls this, so the bots play on until a person is up. */
  const wakeBots = (room: Room) => {
    if (botTimers.has(room) || !nextBotMove(room)) return;
    botTimers.set(room, setTimeout(() => {
      botTimers.delete(room);
      const action = nextBotMove(room); // the game may have moved on while it was thinking
      if (!action) return;
      const error = applyAction(room, action.by, action);
      if (error) { console.error(`Bot move ${action.type} rejected: ${error.key}`); return; }
      armTimer(room, Date.now(), action);
      broadcast(room);
    }, BOT_DELAY_MS));
  };
  /** A resync nobody acted for: same board, no animation to replay. */
  const resync = (room: Room) => broadcast(room, []);

  wss.on('connection', ws => {
    const conn: Conn = { ws, room: null, seat: -1 };
    conns.add(conn);

    ws.on('message', raw => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        send(ws, { t: 'error', message: line('Could not read that message.') });
        return;
      }

      if (msg.t === 'join') {
        const room = getRoom(String(msg.room ?? ''));
        if (!room) { send(ws, { t: 'error', message: line('No such room.') }); return; }
        const result = joinRoom(room, String(msg.name ?? ''), msg.token);
        if ('error' in result) { send(ws, { t: 'error', message: line(result.error) }); return; }
        conn.room = room;
        conn.seat = result.seat ?? -1;
        startSolo(room);
        send(ws, {
          t: 'joined', room: room.code, seat: result.seat,
          ...('token' in result ? { token: result.token } : {}),
        });
        resync(room);
        return;
      }

      if (!conn.room) { send(ws, { t: 'error', message: line('Join a room first.') }); return; }
      // A spectator holds no seat, so every message below has no actor. The
      // client hides the controls; this is what actually enforces it.
      if (conn.seat < 0) {
        send(ws, { t: 'error', message: line('You are watching this game.') });
        return;
      }

      if (msg.t === 'claim') {
        const error = claimSeat(conn.room, conn.seat, { color: msg.color, piece: msg.piece });
        if (error) { send(ws, { t: 'error', message: error }); return; }
        resync(conn.room);
        return;
      }

      if (msg.t === 'settings') {
        const error = setSettings(conn.room, conn.seat, msg.overrides ?? {});
        if (error) { send(ws, { t: 'error', message: error }); return; }
        resync(conn.room);
        return;
      }

      if (msg.t === 'start') {
        const error = startGame(conn.room, conn.seat);
        if (error) { send(ws, { t: 'error', message: error }); return; }
        armTimer(conn.room);
        resync(conn.room);
        return;
      }

      if (msg.t === 'rematch') {
        const error = rematch(conn.room, conn.seat);
        if (error) { send(ws, { t: 'error', message: error }); return; }
        resync(conn.room);
        return;
      }

      if (msg.t === 'extend') {
        const error = extendTurn(conn.room, conn.seat);
        if (error) { send(ws, { t: 'error', message: error }); return; }
        resync(conn.room);
        return;
      }

      if (msg.t === 'say') {
        const error = say(conn.room, conn.seat, String(msg.text ?? ''));
        if (error) { send(ws, { t: 'error', message: error }); return; }
        resync(conn.room);
        return;
      }

      if (msg.t === 'action') {
        const error = applyAction(conn.room, conn.seat, msg.action);
        if (error) { send(ws, { t: 'error', message: error }); return; }
        armTimer(conn.room, Date.now(), msg.action);
        broadcast(conn.room);
        return;
      }

      send(ws, { t: 'error', message: line('Unknown message.') });
    });

    ws.on('close', () => {
      conns.delete(conn);
      if (conn.room && conn.seat >= 0) {
        setOnline(conn.room, conn.seat, false);
        resync(conn.room);
      }
    });
  });

  // One clock for every room: expire deadlines, drop abandoned rooms.
  const timer = setInterval(() => {
    const now = Date.now();
    const seen = new Set<Room>();
    for (const c of conns) if (c.room) seen.add(c.room);
    for (const room of seen) if (tick(room, now)) broadcast(room);
    dropEmptyRooms(now);
  }, 1000);
  timer.unref();

  return {
    app, server, wss,
    start(port: number): Promise<number> {
      return new Promise(resolve => {
        server.listen(port, () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : port);
        });
      });
    },
    close(): Promise<void> {
      clearInterval(timer);
      for (const t of botTimers.values()) clearTimeout(t);
      for (const c of conns) c.ws.terminate();
      return new Promise(resolve => { wss.close(() => server.close(() => resolve())); });
    },
  };
}

// Self-start when run directly rather than imported by a test.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? 8080);
  // Absolute by default, so the directory the process was started from stops
  // being load-bearing under systemd and friends.
  const configDir = process.env.CONFIG_DIR
    ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'configs');
  const srv = createServer(configDir);
  srv.start(port).then(p => console.log(`Listening on http://localhost:${p}`));
}

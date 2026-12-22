import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createServer } from '../src/server/index.js';
import type { ClientMessage, ServerMessage } from '../src/server/protocol.js';

/** Start the server on an ephemeral port for one test. */
async function boot() {
  const srv = createServer('configs');
  const port = await srv.start(0);
  return { srv, port, base: `http://127.0.0.1:${port}` };
}

/** A socket that queues incoming messages so tests can await them in order. */
function client(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const queue: ServerMessage[] = [];
  const waiters: ((m: ServerMessage) => void)[] = [];
  ws.on('message', raw => {
    const msg = JSON.parse(String(raw)) as ServerMessage;
    const w = waiters.shift();
    if (w) w(msg); else queue.push(msg);
  });
  return {
    ws,
    open: () => new Promise<void>(r => ws.once('open', () => r())),
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    next: () => new Promise<ServerMessage>(r => {
      const q = queue.shift();
      if (q) r(q); else waiters.push(r);
    }),
    /** Read messages until one matches, so unrelated broadcasts do not break a test. */
    until: async function <T extends ServerMessage['t']>(t: T) {
      for (;;) {
        const m = await this.next();
        if (m.t === t) return m as Extract<ServerMessage, { t: T }>;
      }
    },
    /** Room broadcasts arrive on every join too, so wait for the one we mean. */
    untilRoom: async function (pred: (m: Extract<ServerMessage, { t: 'room' }>) => boolean) {
      for (;;) {
        const m = await this.until('room');
        if (pred(m)) return m;
      }
    },
    close: () => ws.close(),
  };
}

test('GET /api/presets lists the shipped presets', async () => {
  const { srv, base } = await boot();
  const res = await fetch(`${base}/api/presets`);
  const body = await res.json() as { name: string; board_title: string }[];
  assert.equal(res.status, 200);
  assert.ok(body.some(p => p.name === 'siena'));
  await srv.close();
});

test('POST /api/rooms creates a room and rejects an unknown preset', async () => {
  const { srv, base } = await boot();
  const ok = await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'siena' }),
  });
  const { code } = await ok.json() as { code: string };
  assert.match(code, /^[A-Z0-9]{4,6}$/);

  const bad = await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'nope' }),
  });
  assert.equal(bad.status, 400);
  await srv.close();
});

test('two clients join, start, and both see the same state', async () => {
  const { srv, port, base } = await boot();
  const { code } = await (await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'siena' }),
  })).json() as { code: string };

  const a = client(port), b = client(port);
  await a.open(); await b.open();

  a.send({ t: 'join', room: code, name: 'Alice' });
  const joinedA = await a.until('joined');
  assert.equal(joinedA.seat, 0);

  b.send({ t: 'join', room: code, name: 'Bob' });
  const joinedB = await b.until('joined');
  assert.equal(joinedB.seat, 1);

  a.send({ t: 'start' });
  const roomA = await a.untilRoom(m => m.room.started);
  const roomB = await b.untilRoom(m => m.room.started);
  assert.equal(roomA.room.started, true);
  assert.equal(roomB.room.state!.current, 0);

  a.close(); b.close();
  await srv.close();
});

test('an action from the wrong seat gets an error and no state change', async () => {
  const { srv, port, base } = await boot();
  const { code } = await (await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'siena' }),
  })).json() as { code: string };

  const a = client(port), b = client(port);
  await a.open(); await b.open();
  a.send({ t: 'join', room: code, name: 'Alice' }); await a.until('joined');
  b.send({ t: 'join', room: code, name: 'Bob' }); await b.until('joined');
  a.send({ t: 'start' }); await a.untilRoom(m => m.room.started);

  b.send({ t: 'action', action: { type: 'roll', by: 1 } });
  const err = await b.until('error');
  assert.match(err.message.key, /turn/i);

  a.close(); b.close();
  await srv.close();
});

test('reconnecting with the token restores the seat', async () => {
  const { srv, port, base } = await boot();
  const { code } = await (await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'siena' }),
  })).json() as { code: string };

  const a = client(port), b = client(port);
  await a.open(); await b.open();
  a.send({ t: 'join', room: code, name: 'Alice' });
  const joined = await a.until('joined');
  b.send({ t: 'join', room: code, name: 'Bob' }); await b.until('joined');
  a.send({ t: 'start' }); await a.untilRoom(m => m.room.started);
  a.close();

  const again = client(port);
  await again.open();
  again.send({ t: 'join', room: code, name: 'Alice', token: joined.token });
  const back = await again.until('joined');
  assert.equal(back.seat, 0);

  again.close(); b.close();
  await srv.close();
});

test('joining a room that does not exist is an error, not a crash', async () => {
  const { srv, port } = await boot();
  const a = client(port);
  await a.open();
  a.send({ t: 'join', room: 'ZZZZZ', name: 'Alice' });
  const err = await a.until('error');
  assert.match(err.message.key, /room/i);
  a.close();
  await srv.close();
});

test('malformed input is rejected without killing the connection', async () => {
  const { srv, port } = await boot();
  const a = client(port);
  await a.open();
  a.ws.send('not json at all');
  const err = await a.until('error');
  assert.ok(err.message.key.length > 0);
  assert.equal(a.ws.readyState, WebSocket.OPEN);
  a.close();
  await srv.close();
});

test('a latecomer watches the game and cannot act in it', async () => {
  const { srv, port, base } = await boot();
  const { code } = await (await fetch(`${base}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ preset: 'siena' }),
  })).json() as { code: string };

  const a = client(port), b = client(port), c = client(port);
  await a.open(); await b.open(); await c.open();
  a.send({ t: 'join', room: code, name: 'Alice' }); await a.until('joined');
  b.send({ t: 'join', room: code, name: 'Bob' }); await b.until('joined');
  a.send({ t: 'start' }); await a.untilRoom(m => m.room.started);

  c.send({ t: 'join', room: code, name: 'Carol' });
  const joinedC = await c.until('joined');
  assert.equal(joinedC.seat, null);
  assert.equal(joinedC.token, undefined);

  // The board still arrives, in full.
  const watched = await c.untilRoom(m => m.room.started);
  assert.equal(watched.room.state!.players.length, 2);
  assert.equal(watched.room.seats.length, 2);

  // Everything a seat could do is refused.
  c.send({ t: 'action', action: { type: 'roll', by: 0 } });
  assert.match((await c.until('error')).message.key, /watching/i);
  c.send({ t: 'start' });
  assert.match((await c.until('error')).message.key, /watching/i);

  // And a real player's turn still plays out.
  a.send({ t: 'action', action: { type: 'roll', by: 0 } });
  const rolled = await c.untilRoom(m => m.room.state!.lastRoll !== null);
  assert.ok(rolled.room.state!.lastRoll);

  a.close(); b.close(); c.close();
  await srv.close();
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { loadPreset } from '../src/config/load.js';
import { botMove } from '../src/engine/bot.js';
import { reduce } from '../src/engine/reduce.js';
import { createInitialState, type GameState } from '../src/engine/state.js';
import type { RoomView, ServerMessage } from '../src/server/protocol.js';

process.env.BOT_DELAY_MS = '0';
const { createServer } = await import('../src/server/index.js');
const { createRoom, dropEmptyRooms, getRoom, joinRoom, nextBotMove, setOnline, startSolo } = await import('../src/server/rooms.js');

const siena = loadPreset('configs/siena', 'siena');
const people = ['A', 'B', 'C'].map(name => ({ name, token: name }));

test('bots play long games with legal moves only, and some of them finish', () => {
  let finished = 0;
  for (let seed = 1; seed <= 24; seed++) {
    let s = createInitialState(siena, people, seed);
    for (let i = 0; i < 4000 && s.phase.kind !== 'over'; i++) {
      const action = botMove(s, siena, [0, 1, 2]);
      assert.ok(action, `stuck in ${s.phase.kind}`);
      const out = reduce(s, action, siena);
      assert.equal(out.events.find(e => e.error)?.line?.key, undefined, action.type);
      s = out.state;
    }
    if (s.phase.kind === 'over') finished += 1;
  }
  assert.ok(finished > 0, 'no game ever finished');
});

test('a bot waits for people, and only takes trades that suit it', () => {
  const s = createInitialState(siena, people, 1);
  assert.equal(botMove(s, siena, [1, 2]), null);

  const at = (name: string) => siena.board.findIndex(x => x.name === name);
  const [a, b] = [at('Via Camollia'), at('Via dei Montanini')];
  s.properties[a]!.owner = 0;
  s.properties[b]!.owner = 1;
  const offer = (cash: number, spaces: number[]): GameState => ({
    ...s, trades: [{ id: 1, from: 0, to: 1, give: { cash, spaces: [], jailCards: 0 }, want: { cash: 0, spaces, jailCards: 0 } }],
  });
  // Via dei Montanini would complete the brown group for player 0, at any price.
  assert.equal(botMove(offer(1000, [b]), siena, [1, 2])?.type, 'reject_trade');
  s.properties[a]!.owner = 2;
  assert.equal(botMove(offer(1000, [b]), siena, [1, 2])?.type, 'accept_trade');
  assert.equal(botMove(offer(10, [b]), siena, [1, 2])?.type, 'reject_trade');
});

test('bots stop when the person leaves, and do not keep the room alive', () => {
  const room = createRoom(siena, 1);
  room.solo = true;
  joinRoom(room, 'Ann');
  startSolo(room);
  room.state!.current = 1;
  assert.ok(nextBotMove(room));
  setOnline(room, 0, false);
  assert.equal(nextBotMove(room), null);
  dropEmptyRooms(room.lastSeen + 2 * 60 * 60 * 1000);
  assert.equal(getRoom(room.code), undefined);
});

test('a solo game starts at once, and the turn comes back to the player', { timeout: 20_000 }, async () => {
  const srv = createServer('configs');
  const port = await srv.start(0);
  const res = await fetch(`http://127.0.0.1:${port}/api/rooms`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ preset: 'siena', solo: true }),
  });
  const { code } = await res.json() as { code: string };
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const act = (type: string) => ws.send(JSON.stringify({ t: 'action', action: { type, by: 0 } }));
  const room = await new Promise<RoomView>((resolve, reject) => {
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', room: code, name: 'Ann' })));
    ws.on('message', raw => {
      const msg = JSON.parse(String(raw)) as ServerMessage;
      // A bot's bid can cross our pass on the wire; the server rightly refuses the second one.
      if (msg.t === 'error' && msg.message.key === 'You already passed.') return;
      if (msg.t === 'error') return reject(new Error(msg.message.key));
      if (msg.t !== 'room' || !msg.room.state) return;
      const { phase, current, turn } = msg.room.state;
      if (current === 0 && turn > 6) return resolve(msg.room);
      if (phase.kind === 'auction' && !phase.out.includes(0) && phase.highBidder !== 0) act('pass_bid');
      else if (current !== 0) return;
      else if (phase.kind === 'awaiting_roll') act('roll');
      else if (phase.kind === 'awaiting_buy') act('decline');
      else if (phase.kind === 'awaiting_end') act('end_turn');
    });
  }).finally(() => { ws.close(); return srv.close(); });
  assert.deepEqual(room.seats.map(s => s.name), ['Ann', 'Bruno', 'Clara']);
  assert.equal(room.deadlineIn, null);
});

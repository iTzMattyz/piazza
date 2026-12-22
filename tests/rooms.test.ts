import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import {
  createRoom, getRoom, joinRoom, startGame, applyAction, setOnline, view, say, rematch,
  armTimer, extendTurn,
} from '../src/server/rooms.js';

const cfg = loadPreset('configs/siena', 'siena');

function roomWithTwo() {
  const room = createRoom(cfg, 1);
  const a = joinRoom(room, 'Alice');
  const b = joinRoom(room, 'Bob');
  if ('error' in a || 'error' in b) throw new Error('join failed');
  if (a.seat === null || b.seat === null) throw new Error('joined as a spectator');
  return { room, a, b };
}

test('a new room has a code and is findable by it', () => {
  const room = createRoom(cfg, 1);
  assert.match(room.code, /^[A-Z0-9]{4,6}$/);
  assert.equal(getRoom(room.code), room);
  assert.equal(getRoom('NOPE'), undefined);
});

test('joining assigns seats in order and returns a token', () => {
  const { a, b } = roomWithTwo();
  assert.equal(a.seat, 0);
  assert.equal(b.seat, 1);
  assert.notEqual(a.token, b.token);
  assert.ok(a.token.length >= 16);
});

test('rejoining with a token reclaims the same seat', () => {
  const { room, a } = roomWithTwo();
  setOnline(room, 0, false);
  const again = joinRoom(room, 'Alice', a.token);
  if ('error' in again) throw new Error(again.error);
  assert.equal(again.seat, 0);
  assert.equal(view(room).seats[0]!.online, true);
});

test('a bad token joins as a new seat before the game starts', () => {
  const { room } = roomWithTwo();
  const c = joinRoom(room, 'Carol', 'not-a-real-token');
  if ('error' in c) throw new Error(c.error);
  assert.equal(c.seat, 2);
});

test('joining a full room is refused', () => {
  const room = createRoom({ ...cfg, rules: { ...cfg.rules, max_players: 2 } }, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  const third = joinRoom(room, 'Carol');
  assert.ok('error' in third);
});

test('joining a started game without a token watches instead of taking a seat', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  const late = joinRoom(room, 'Carol');
  if ('error' in late) throw new Error(late.error);
  assert.equal(late.seat, null);
  // A spectator is not at the table: no seat, no piece, no colour taken.
  assert.equal(view(room).seats.length, 2);
});

test('a full room can still be watched once the game is under way', () => {
  const room = createRoom({ ...cfg, rules: { ...cfg.rules, max_players: 2 } }, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  startGame(room, 0);
  const late = joinRoom(room, 'Carol');
  assert.deepEqual(late, { seat: null });
});

test('only the host can start, and only with enough players', () => {
  const room = createRoom(cfg, 1);
  const a = joinRoom(room, 'Alice');
  if ('error' in a) throw new Error('join failed');
  assert.ok(startGame(room, 0), 'one player is not enough');
  joinRoom(room, 'Bob');
  assert.ok(startGame(room, 1), 'non-host cannot start');
  assert.equal(startGame(room, 0), null);
  assert.equal(view(room).started, true);
});

test('actions from the wrong seat are refused with a message', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  const err = applyAction(room, 1, { type: 'roll', by: 1 });
  assert.ok(err);
});

test('an action is attributed to the calling seat, not the claimed one', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  // Seat 0 tries to act as seat 1; the server overrides `by`.
  const err = applyAction(room, 0, { type: 'roll', by: 1 });
  assert.equal(err, null);
  assert.equal(view(room).state!.current, 0);
});

test('the view hides the deck order and the test dice queue', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  const v = view(room);
  assert.equal(v.state!.chanceLeft, 14);
  assert.ok(!('chanceDeck' in v.state!));
  assert.ok(!('forcedDice' in v.state!));
  assert.ok(!('rng' in v.state!));
});

test('the log accumulates events and is capped', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  for (let i = 0; i < 400; i++) {
    const s = view(room).state!;
    if (s.phase.kind === 'over') break;
    const phase = s.phase;
    const seat = phase.kind === 'auction'
        ? s.players.find(p => !p.bankrupt && !phase.out.includes(p.id))!.id
      : phase.kind === 'debt' ? phase.debtor
      : s.current;
    const action = s.phase.kind === 'awaiting_roll' ? { type: 'roll' as const, by: seat }
      : s.phase.kind === 'awaiting_buy' ? { type: 'decline' as const, by: seat }
      : s.phase.kind === 'auction' ? { type: 'pass_bid' as const, by: seat }
      : s.phase.kind === 'debt' ? { type: 'declare_bankrupt' as const, by: seat }
      : { type: 'end_turn' as const, by: seat };
    applyAction(room, seat, action);
  }
  assert.ok(view(room).log.length > 50, 'the game actually progressed');
  assert.ok(view(room).log.length <= 200, 'the log is capped');
});

test('chat keeps what was typed, trimmed and capped, and refuses an empty line', () => {
  const { room } = roomWithTwo();
  assert.equal(say(room, 0, '  hello   there  '), null);
  assert.deepEqual(
    room.chat.map(c => ({ seat: c.seat, name: c.name, text: c.text })),
    [{ seat: 0, name: 'Alice', text: 'hello there' }],
  );

  assert.ok(say(room, 0, '   '));           // nothing to say
  assert.equal(room.chat.length, 1);

  say(room, 1, 'x'.repeat(500));
  assert.equal(room.chat[1]!.text.length, 200);
  assert.equal(view(room).chat.length, 2);
});

test('only the host can call a rematch, and only once the game is over', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);
  say(room, 0, 'good luck');

  assert.ok(rematch(room, 0), 'refused while the game is still going');
  room.state!.phase = { kind: 'over', winner: 0 };
  assert.ok(rematch(room, 1), 'refused for anyone but the host');

  const seed = room.seed;
  assert.equal(rematch(room, 0), null);
  assert.equal(room.state, null);
  assert.equal(view(room).started, false);
  assert.equal(room.log.length, 0);
  assert.notEqual(room.seed, seed, 'a rematch is not a replay of the same dice');
  // The table itself survives: same seats, and the chat is not wiped.
  assert.equal(room.seats.length, 2);
  assert.equal(room.chat.length, 1);
});

test('the host can buy the player on the clock another minute', () => {
  const { room } = roomWithTwo();
  startGame(room, 0);

  const now = 1_000_000;
  assert.ok(extendTurn(room, 0, now), 'nothing is on the clock yet');

  armTimer(room, now);
  const armed = room.deadline!;
  assert.ok(armed > now);

  assert.ok(extendTurn(room, 1, now), 'only the host');
  assert.equal(room.deadline, armed, 'a refusal changes nothing');

  assert.equal(extendTurn(room, 0, now), null);
  assert.equal(room.deadline, armed + 60_000);
  assert.equal(view(room).log.at(-1)!.key, '{name} gets another minute.');

  // A deadline that has already slipped past is extended from now, not from the
  // stale stamp, so the extra minute is actually a minute.
  room.deadline = now - 5_000;
  extendTurn(room, 0, now);
  assert.equal(room.deadline, now + 60_000);
});

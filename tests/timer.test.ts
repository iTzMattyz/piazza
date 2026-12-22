import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import { createRoom, joinRoom, startGame, applyAction, armTimer, autoAction, tick, view } from '../src/server/rooms.js';

const cfg = loadPreset('configs/siena', 'siena');

function started(rules: Partial<typeof cfg.rules> = {}) {
  const room = createRoom({ ...cfg, rules: { ...cfg.rules, ...rules } }, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  startGame(room, 0);
  return room;
}

test('arming sets a deadline turn_timer_seconds into the future', () => {
  const room = started({ turn_timer_seconds: 90 });
  armTimer(room, 1_000);
  assert.equal(room.deadline, 1_000 + 90_000);
});

test('turn_timer_seconds = 0 disables the timer', () => {
  const room = started({ turn_timer_seconds: 0 });
  armTimer(room, 1_000);
  assert.equal(room.deadline, null);
});

test('tick before the deadline changes nothing', () => {
  const room = started({ turn_timer_seconds: 90 });
  armTimer(room, 1_000);
  assert.equal(tick(room, 50_000), false);
  assert.equal(view(room).state!.turn, 1);
});

test('an expired awaiting_roll deadline rolls for the player', () => {
  const room = started({ turn_timer_seconds: 10 });
  armTimer(room, 0);
  assert.equal(tick(room, 11_000), true);
  assert.notEqual(view(room).state!.lastRoll, null);
});

test('an expired awaiting_buy deadline declines', () => {
  const room = started({ turn_timer_seconds: 10, auctions_enabled: false });
  room.state!.forcedDice = [[1, 0]];
  applyAction(room, 0, { type: 'roll', by: 0 });
  assert.equal(view(room).state!.phase.kind, 'awaiting_buy');
  armTimer(room, 0);
  tick(room, 11_000);
  assert.equal(view(room).state!.properties[1]!.owner, null);
});

test('an expired auction deadline closes the auction', () => {
  const room = started({ turn_timer_seconds: 10 });
  room.state!.forcedDice = [[1, 0]];
  applyAction(room, 0, { type: 'roll', by: 0 });
  applyAction(room, 0, { type: 'decline', by: 0 });
  assert.equal(view(room).state!.phase.kind, 'auction');
  armTimer(room, 0);
  tick(room, 11_000);
  assert.notEqual(view(room).state!.phase.kind, 'auction');
});

test('an expired debt deadline declares bankruptcy', () => {
  const room = started({ turn_timer_seconds: 10 });
  room.state!.phase = { kind: 'debt', debtor: 0, amount: 99999, creditor: 1 };
  armTimer(room, 0);
  tick(room, 11_000);
  assert.equal(view(room).state!.players[0]!.bankrupt, true);
});

test('the timer rearms after an auto action', () => {
  const room = started({ turn_timer_seconds: 10 });
  armTimer(room, 0);
  tick(room, 11_000);
  assert.equal(room.deadline, 11_000 + 10_000);
});

test('the deadline clears when the game is over', () => {
  const room = started({ turn_timer_seconds: 10 });
  room.state!.phase = { kind: 'over', winner: 0 };
  armTimer(room, 1_000);
  assert.equal(room.deadline, null);
});

test('repeated ticks drive a stalled game to completion rather than looping', () => {
  const room = started({ turn_timer_seconds: 10 });
  armTimer(room, 0);
  let now = 0;
  for (let i = 0; i < 2000 && view(room).state!.phase.kind !== 'over'; i++) {
    now += 11_000;
    tick(room, now);
  }
  assert.ok(view(room).state!.turn > 10, 'the game advanced under auto-play alone');
});

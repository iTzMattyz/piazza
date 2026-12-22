import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import { createRoom, joinRoom, startGame, applyAction, armTimer, tick } from '../src/server/rooms.js';

const cfg = loadPreset('configs/siena', 'siena');

function started() {
  const room = createRoom(cfg, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  startGame(room, 0);
  return room;
}

test('a fresh room has no pending animation', () => {
  assert.deepEqual(createRoom(cfg, 1).lastFx, []);
});

test('an accepted action leaves its fx on the room', () => {
  const room = started();
  room.state!.forcedDice = [[3, 4]];
  applyAction(room, 0, { type: 'roll', by: 0 });
  assert.ok(room.lastFx.some(f => f.kind === 'dice' && f.d1 === 3 && f.d2 === 4));
  assert.ok(room.lastFx.some(f => f.kind === 'move' && f.to === 7));
});

test('a rejected action leaves no fx behind', () => {
  const room = started();
  room.state!.forcedDice = [[3, 4]];
  applyAction(room, 0, { type: 'roll', by: 0 });
  applyAction(room, 1, { type: 'roll', by: 1 });      // not Bob's turn
  assert.deepEqual(room.lastFx, [], 'a refusal clears the previous action fx');
});

test('an auto-played action publishes its fx too', () => {
  const room = started();
  armTimer(room, 0);
  assert.equal(tick(room, 999_000), true);
  assert.ok(room.lastFx.some(f => f.kind === 'dice'));
});

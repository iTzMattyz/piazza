import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import { createRoom, joinRoom, startGame, applyAction, armTimer, tick, view } from '../src/server/rooms.js';

const cfg = loadPreset('configs/siena', 'siena');

function started(rules: Partial<typeof cfg.rules> = {}) {
  const room = createRoom({ ...cfg, rules: { ...cfg.rules, ...rules } }, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  startGame(room, 0);
  return room;
}

/** Player 0 lands on Via Camollia and declines, opening an auction. */
function auctioning(rules: Partial<typeof cfg.rules> = {}) {
  const room = started(rules);
  room.state!.forcedDice = [[1, 0]];
  applyAction(room, 0, { type: 'roll', by: 0 });
  applyAction(room, 0, { type: 'decline', by: 0 });
  return room;
}

test('an auction deadline uses auction_timer_seconds, not the turn timer', () => {
  const room = auctioning({ turn_timer_seconds: 90, auction_timer_seconds: 10 });
  armTimer(room, 1_000);
  assert.equal(view(room).state!.phase.kind, 'auction');
  assert.equal(room.deadline, 1_000 + 10_000);
});

test('a non-auction deadline still uses turn_timer_seconds', () => {
  const room = started({ turn_timer_seconds: 90, auction_timer_seconds: 10 });
  armTimer(room, 1_000);
  assert.equal(room.deadline, 1_000 + 90_000);
});

test('a bid resets the auction clock', () => {
  const room = auctioning({ auction_timer_seconds: 10 });
  armTimer(room, 0);
  assert.equal(room.deadline, 10_000);
  assert.equal(applyAction(room, 1, { type: 'bid', by: 1, amount: 20 }), null);
  armTimer(room, 4_000, { type: 'bid', by: 1, amount: 20 });
  assert.equal(room.deadline, 14_000);
});

test('passing does not buy the table more time', () => {
  const room = auctioning({ auction_timer_seconds: 10 });
  armTimer(room, 0);
  assert.equal(applyAction(room, 1, { type: 'pass_bid', by: 1 }), null);
  armTimer(room, 4_000, { type: 'pass_bid', by: 1 });
  assert.equal(room.deadline, 10_000, 'still the original deadline');
});

test('auction_timer_seconds = 0 disables the auction clock', () => {
  const room = auctioning({ turn_timer_seconds: 90, auction_timer_seconds: 0 });
  armTimer(room, 1_000);
  assert.equal(room.deadline, null);
});

test('an expired auction deadline closes the whole auction at once', () => {
  const room = auctioning({ auction_timer_seconds: 10 });
  applyAction(room, 1, { type: 'bid', by: 1, amount: 20 });
  armTimer(room, 0);
  assert.equal(tick(room, 11_000), true);
  assert.equal(view(room).state!.phase.kind, 'awaiting_end');
  assert.equal(view(room).state!.properties[1]!.owner, 1, 'the leader takes it');
});

test('the view sends time remaining, not an absolute epoch deadline', () => {
  const room = auctioning({ auction_timer_seconds: 10 });
  armTimer(room, 1_000);
  // A duration survives the trip to a machine whose clock disagrees with ours;
  // an absolute stamp would read as already expired there.
  assert.equal(view(room, 4_000).deadlineIn, 7_000);
  assert.equal(view(room, 99_000).deadlineIn, 0, 'and never goes negative');
});

test('no clock means no countdown to show', () => {
  const room = auctioning({ auction_timer_seconds: 0 });
  armTimer(room, 1_000);
  assert.equal(view(room, 4_000).deadlineIn, null);
});

test('the default preset ships a 10 second auction clock', () => {
  assert.equal(cfg.rules.auction_timer_seconds, 10);
});

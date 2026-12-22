import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, withDice, apply, step } from './_fixtures.js';

// Dice are mostly chosen so landings are a plain unowned property. Landing on a
// Surprise or Chest space would make these assertions depend on the card drawn
// once Task 14 lands. A test that continues past the roll (end_turn, or
// checking turn order) instead uses dice that land on an inert space --
// landing on a buyable unowned property now opens awaiting_buy (Task 10),
// which end_turn correctly refuses until it is resolved with buy/decline.
test('rolling moves the current player forward by the dice total', () => {
  const s = apply(withDice(newGame(), [[1, 2]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.pos, 3);
  assert.deepEqual(s.lastRoll, [1, 2]);
});

test('a player who is not the current player cannot roll', () => {
  const out = step(withDice(newGame(), [[3, 4]]), { type: 'roll', by: 1 });
  assert.ok(out.events.some(e => e.error));
  assert.equal(out.state.players[1]!.pos, 0);
});

test('rolling twice in one turn without doubles is rejected', () => {
  const s = apply(withDice(newGame(), [[1, 2]]), { type: 'roll', by: 0 });
  assert.ok(step(s, { type: 'roll', by: 0 }).events.some(e => e.error));
});

test('end_turn passes to the next player', () => {
  // [4, 6]: not doubles, sum 10 lands on Jail (just visiting) -- inert, so
  // the phase is awaiting_end right after the roll.
  let s = apply(withDice(newGame(), [[4, 6]]), { type: 'roll', by: 0 });
  s = apply(s, { type: 'end_turn', by: 0 });
  assert.equal(s.current, 1);
  assert.equal(s.phase.kind, 'awaiting_roll');
});

test('doubles grant another roll to the same player', () => {
  let s = apply(withDice(newGame(), [[2, 2], [1, 3]]), { type: 'roll', by: 0 });
  assert.equal(s.phase.kind, 'awaiting_roll', 'doubles should return to awaiting_roll');
  s = apply(s, { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.pos, 8);
  assert.equal(s.current, 0);
});

test('three consecutive doubles send the player to jail without moving', () => {
  const s = apply(withDice(newGame(), [[2, 2], [3, 3], [4, 4]]),
    { type: 'roll', by: 0 }, { type: 'roll', by: 0 }, { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.inJail, true);
  assert.equal(s.players[0]!.pos, 10);
  assert.equal(s.current, 1, 'going to jail ends the turn');
});

test('passing GO pays go_payout once', () => {
  const g = newGame();
  g.players[0]!.pos = 38;
  const s = apply(withDice(g, [[3, 4]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.pos, 5);
  assert.equal(s.players[0]!.cash, 1700);
});

test('bankrupt players are skipped in turn order', () => {
  const g = newGame(['Alice', 'Bob', 'Carol']);
  g.players[1]!.bankrupt = true;
  // [4, 6]: lands on Jail (just visiting), so end_turn is legal right after.
  const s = apply(withDice(g, [[4, 6]]), { type: 'roll', by: 0 }, { type: 'end_turn', by: 0 });
  assert.equal(s.current, 2);
});

test('the reducer never mutates the state it was given', () => {
  const before = withDice(newGame(), [[1, 2]]);
  const snapshot = JSON.stringify(before);
  step(before, { type: 'roll', by: 0 });
  assert.equal(JSON.stringify(before), snapshot);
});

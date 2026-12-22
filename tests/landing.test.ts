import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg, newGame, withDice, apply } from './_fixtures.js';
import { reduce } from '../src/engine/reduce.js';

test('landing on an unowned property offers the purchase', () => {
  const s = apply(withDice(newGame(), [[1, 0]]), { type: 'roll', by: 0 });
  assert.deepEqual(s.phase, { kind: 'awaiting_buy', space: 1 });
});

test('buying takes the cash and records the owner', () => {
  let s = apply(withDice(newGame(), [[1, 0]]), { type: 'roll', by: 0 });
  s = apply(s, { type: 'buy', by: 0 });
  assert.equal(s.players[0]!.cash, 1440);
  assert.equal(s.properties[1]!.owner, 0);
  assert.equal(s.phase.kind, 'awaiting_end');
});

test('a player who cannot afford a property is still offered it, and may auction it', () => {
  const g = newGame();
  g.players[0]!.cash = 10;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.phase.kind, 'awaiting_buy', 'they get a chance to mortgage first');
  assert.equal(apply(s, { type: 'decline', by: 0 }).phase.kind, 'auction');
});

test('landing on an owned property pays rent to the owner', () => {
  const g = newGame();
  g.properties[1]!.owner = 1;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.cash, 1498);
  assert.equal(s.players[1]!.cash, 1502);
  assert.equal(s.phase.kind, 'awaiting_end');
});

test('landing on your own property costs nothing', () => {
  const g = newGame();
  g.properties[1]!.owner = 0;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.cash, 1500);
});

test('a percentage tax takes a share of the cash in hand', () => {
  const s = apply(withDice(newGame(), [[2, 2]]), { type: 'roll', by: 0 });   // index 4, Income Tax 10%
  assert.equal(s.players[0]!.cash, 1350, '10% of 1500');
});

test('a percentage tax scales with what you are actually holding', () => {
  const g = newGame();
  g.players[0]!.cash = 40;
  const s = apply(withDice(g, [[2, 2]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.cash, 36, '10% of 40, not a flat bill they cannot pay');
  assert.notEqual(s.phase.kind, 'debt', 'and so never opens a debt they cannot clear');
});

test('a flat tax is still deducted whole', () => {
  const g = newGame();
  g.players[0]!.pos = 36;
  const s = apply(withDice(g, [[1, 1]]), { type: 'roll', by: 0 });   // index 38, Palio Tax
  assert.equal(s.players[0]!.cash, 1425, 'Palio Tax is 75');
});

test('with free_parking_pot on, tax feeds the pot and Free Parking pays it out', () => {
  const potCfg = { ...cfg, rules: { ...cfg.rules, free_parking_pot: true } };
  // [3, 1] (not doubles) so this roll doesn't also claim a bonus reroll for
  // player 0 -- that would leave end_turn rejected and current stuck on 0.
  let s = reduce({ ...newGame(), forcedDice: [[3, 1]] }, { type: 'roll', by: 0 }, potCfg).state;   // index 4, Income Tax
  assert.equal(s.pot, 150);
  s = reduce(s, { type: 'end_turn', by: 0 }, potCfg).state;
  s.players[1]!.pos = 18;
  s = reduce({ ...s, forcedDice: [[1, 1]] }, { type: 'roll', by: 1 }, potCfg).state;   // to 20
  assert.equal(s.players[1]!.cash, 1650);
  assert.equal(s.pot, 0);
});

test('Go To Jail jails the player and ends the turn', () => {
  const g = newGame();
  g.players[0]!.pos = 28;
  const s = apply(withDice(g, [[1, 1]]), { type: 'roll', by: 0 });   // 28 + 2 = 30
  assert.equal(s.players[0]!.inJail, true);
  assert.equal(s.players[0]!.pos, 10);
  assert.equal(s.current, 1, 'jail ends the turn even on doubles');
});

test('affordable rent is paid straight away', () => {
  const g = newGame();
  g.players[0]!.cash = 5;
  g.properties[1]!.owner = 1;
  g.properties[3]!.owner = 1;      // complete brown group, rent 4
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.phase.kind, 'awaiting_end');
  assert.equal(s.players[0]!.cash, 1);
});

test('rent the payer cannot cover opens the debt phase', () => {
  const g = newGame();
  g.players[0]!.cash = 2;
  g.properties[39]!.owner = 1;
  g.properties[39]!.houses = 5;    // Piazza del Campo hotel, rent 2000
  g.players[0]!.pos = 38;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  // The 2 in hand goes over at once; the rest stays owed.
  assert.deepEqual(s.phase, { kind: 'debt', debtor: 0, amount: 1998, creditor: 1 });
  assert.equal(s.players[0]!.cash, 0);
});

// Obligation 2: the bonus reroll for doubles must survive a landing phase
// that resolves later than the roll that opened it. Buying an unowned
// property is the simplest such phase (awaiting_buy); doubles here must
// still hand the turn back to the same player as awaiting_roll rather than
// being lost (stuck) or silently passing the turn.
test('doubles onto an unowned property still grants a reroll after buying it', () => {
  let s = apply(withDice(newGame(), [[3, 3]]), { type: 'roll', by: 0 });   // 0 + 6 = 6, Via Garibaldi
  assert.deepEqual(s.phase, { kind: 'awaiting_buy', space: 6 });
  s = apply(s, { type: 'buy', by: 0 });
  assert.deepEqual(s.phase, { kind: 'awaiting_roll' });
  assert.equal(s.current, 0, 'still the same player after a doubles reroll');
});

// Obligation 1: rentFor doesn't know who is landing, so the caller (landing.ts)
// must be the one to skip charging when the lander owns the space. Covered
// above by 'landing on your own property costs nothing'; this adds a second
// case where the property has houses, so a missed guard would move real money.
test('landing on your own developed property still costs nothing', () => {
  const g = newGame();
  g.properties[1]!.owner = 0;
  g.properties[1]!.houses = 3;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.cash, 1500);
  assert.equal(s.phase.kind, 'awaiting_end');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg, newGame, withDice, apply, step } from './_fixtures.js';
import { reduce } from '../src/engine/reduce.js';

/** Player 0 lands on Via Camollia and declines it. */
function declined(names = ['Alice', 'Bob']) {
  const s = apply(withDice(newGame(names), [[1, 0]]), { type: 'roll', by: 0 });
  return apply(s, { type: 'decline', by: 0 });
}

test('declining opens an auction open to everyone at once', () => {
  const s = declined();
  assert.equal(s.phase.kind, 'auction');
  if (s.phase.kind !== 'auction') throw new Error('unreachable');
  assert.equal(s.phase.space, 1);
  assert.equal(s.phase.high, 0);
  assert.equal(s.phase.highBidder, null);
  assert.deepEqual(s.phase.out, []);
});

test('anyone may open the bidding, in any order', () => {
  let s = apply(declined(), { type: 'bid', by: 0, amount: 25 });
  if (s.phase.kind !== 'auction') throw new Error('unreachable');
  assert.equal(s.phase.highBidder, 0);
  s = apply(s, { type: 'bid', by: 1, amount: 30 });
  if (s.phase.kind !== 'auction') throw new Error('unreachable');
  assert.equal(s.phase.highBidder, 1);
});

test('a bid must beat the current high bid', () => {
  let s = apply(declined(), { type: 'bid', by: 1, amount: 50 });
  assert.ok(step(s, { type: 'bid', by: 0, amount: 50 }).events.some(e => e.error));
  s = apply(s, { type: 'bid', by: 0, amount: 60 });
  if (s.phase.kind !== 'auction') throw new Error('unreachable');
  assert.equal(s.phase.high, 60);
  assert.equal(s.phase.highBidder, 0);
});

test('a player who passed cannot bid again', () => {
  const s = apply(declined(['Alice', 'Bob', 'Carol']), { type: 'pass_bid', by: 0 });
  assert.ok(step(s, { type: 'bid', by: 0, amount: 10 }).events.some(e => e.error));
});

test('the high bidder cannot pass on their own bid', () => {
  const s = apply(declined(['Alice', 'Bob', 'Carol']), { type: 'bid', by: 1, amount: 10 });
  assert.ok(step(s, { type: 'pass_bid', by: 1 }).events.some(e => e.error));
});

test('a bid nobody else can cover wins instantly', () => {
  const g = newGame(['Alice', 'Bob', 'Carol']);
  g.players[0]!.cash = 40;
  g.players[2]!.cash = 40;
  let s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  s = apply(s, { type: 'decline', by: 0 });
  s = apply(s, { type: 'bid', by: 1, amount: 50 });
  assert.equal(s.phase.kind, 'awaiting_end', 'nobody left could raise it');
  assert.equal(s.properties[1]!.owner, 1);
});

test('bidding more than you have is rejected', () => {
  assert.ok(step(declined(), { type: 'bid', by: 1, amount: 9999 }).events.some(e => e.error));
});

test('when everyone but the high bidder passes, they buy at their bid', () => {
  let s = apply(declined(), { type: 'bid', by: 1, amount: 40 });
  s = apply(s, { type: 'pass_bid', by: 0 });
  assert.equal(s.properties[1]!.owner, 1);
  assert.equal(s.players[1]!.cash, 1460);
  assert.equal(s.phase.kind, 'awaiting_end');
  assert.equal(s.current, 0, 'the auction does not change whose turn it is');
});

test('if everyone passes with no bid the property stays unowned', () => {
  let s = apply(declined(), { type: 'pass_bid', by: 1 });
  s = apply(s, { type: 'pass_bid', by: 0 });
  assert.equal(s.properties[1]!.owner, null);
  assert.equal(s.phase.kind, 'awaiting_end');
});

test('an auction runs until every rival of the leader has passed', () => {
  let s = declined(['Alice', 'Bob', 'Carol']);
  s = apply(s, { type: 'bid', by: 1, amount: 20 });
  s = apply(s, { type: 'pass_bid', by: 2 });
  assert.equal(s.phase.kind, 'auction', 'player 0 can still raise it');
  s = apply(s, { type: 'bid', by: 0, amount: 30 });
  assert.equal(s.phase.kind, 'auction', 'player 1 can still raise it back');
  s = apply(s, { type: 'pass_bid', by: 1 });
  assert.equal(s.phase.kind, 'awaiting_end');
  assert.equal(s.properties[1]!.owner, 0);
});

test('a property you cannot afford is still offered, so you can raise the cash', () => {
  const g = newGame();
  g.players[0]!.cash = 10;
  const s = apply(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(s.phase.kind, 'awaiting_buy');
  assert.ok(step(s, { type: 'buy', by: 0 }).events.some(e => e.error), 'but not on credit');
  assert.equal(apply(s, { type: 'decline', by: 0 }).phase.kind, 'auction');
});

test('declining after doubles keeps the reroll, with or without an auction', () => {
  const noAuction = { ...cfg, rules: { ...cfg.rules, auctions_enabled: false } };
  let s = reduce({ ...newGame(), forcedDice: [[3, 3]] }, { type: 'roll', by: 0 }, noAuction).state;
  s = reduce(s, { type: 'decline', by: 0 }, noAuction).state;
  assert.equal(s.phase.kind, 'awaiting_roll');
  assert.equal(s.current, 0);

  let a = apply(withDice(newGame(), [[3, 3]]), { type: 'roll', by: 0 }, { type: 'decline', by: 0 });
  a = apply(a, { type: 'pass_bid', by: 0 }, { type: 'pass_bid', by: 1 });
  assert.equal(a.phase.kind, 'awaiting_roll');
  assert.equal(a.current, 0);
});

test('auctions_enabled = false skips the auction entirely', () => {
  const noAuction = { ...cfg, rules: { ...cfg.rules, auctions_enabled: false } };
  let s = reduce({ ...newGame(), forcedDice: [[1, 0]] }, { type: 'roll', by: 0 }, noAuction).state;
  s = reduce(s, { type: 'decline', by: 0 }, noAuction).state;
  assert.equal(s.phase.kind, 'awaiting_end');
  assert.equal(s.properties[1]!.owner, null);
});

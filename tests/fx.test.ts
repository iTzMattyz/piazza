import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg, newGame, withDice, step } from './_fixtures.js';
import type { GameEvent } from '../src/engine/state.js';

const fx = (events: GameEvent[], kind: string) =>
  events.map(e => e.fx).filter((f): f is NonNullable<GameEvent['fx']> => !!f && f.kind === kind);

test('rolling emits a dice payload matching the roll', () => {
  const out = step(withDice(newGame(), [[3, 4]]), { type: 'roll', by: 0 });
  const dice = fx(out.events, 'dice');
  assert.equal(dice.length, 1);
  assert.deepEqual(dice[0], { kind: 'dice', d1: 3, d2: 4 });
});

test('a move emits from, to and passedGo=false when it does not wrap', () => {
  const out = step(withDice(newGame(), [[3, 4]]), { type: 'roll', by: 0 });
  const moves = fx(out.events, 'move');
  assert.deepEqual(moves[0], { kind: 'move', player: 0, from: 0, to: 7, passedGo: false });
});

test('a move that wraps past GO sets passedGo', () => {
  const g = newGame();
  g.players[0]!.pos = 38;
  const out = step(withDice(g, [[2, 2]]), { type: 'roll', by: 0 });   // 38 + 4 = 2
  const moves = fx(out.events, 'move');
  assert.deepEqual(moves[0], { kind: 'move', player: 0, from: 38, to: 2, passedGo: true });
});

test('a backwards card move does not claim to have passed GO', () => {
  const g = newGame();
  const i = cfg.chance.findIndex(c => c.text.includes('Go back three spaces'));
  g.chanceDeck = [i, ...g.chanceDeck.filter(x => x !== i)];
  g.players[0]!.pos = 5;                       // 7 is Surprise; roll 1+1 lands there
  const out = step(withDice(g, [[1, 1]]), { type: 'roll', by: 0 });
  const moves = fx(out.events, 'move');
  const back = moves.find(m => m.kind === 'move' && m.from === 7);
  assert.ok(back, 'the card move was emitted');
  assert.equal(back.kind === 'move' && back.passedGo, false);
});

test('paying rent emits cash payloads for both sides', () => {
  const g = newGame();
  g.properties[1]!.owner = 1;
  const out = step(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  const cash = fx(out.events, 'cash');
  assert.ok(cash.some(c => c.kind === 'cash' && c.player === 0 && c.delta === -2), 'payer debited');
  assert.ok(cash.some(c => c.kind === 'cash' && c.player === 1 && c.delta === 2), 'owner credited');
});

test('passing GO emits a positive cash payload', () => {
  const g = newGame();
  g.players[0]!.pos = 38;
  const out = step(withDice(g, [[2, 2]]), { type: 'roll', by: 0 });
  const cash = fx(out.events, 'cash');
  assert.ok(cash.some(c => c.kind === 'cash' && c.player === 0 && c.delta === 200));
});

test('drawing a card emits which deck and its text', () => {
  const g = newGame();
  g.players[0]!.pos = 5;
  const out = step(withDice(g, [[1, 1]]), { type: 'roll', by: 0 });   // index 7, Surprise
  const cards = fx(out.events, 'card');
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.kind === 'card' && cards[0]!.deck, 'chance');
  assert.ok(cards[0]!.kind === 'card' && cards[0]!.text.length > 0);
});

test('going to jail emits a jail payload', () => {
  const g = newGame();
  g.players[0]!.pos = 28;
  const out = step(withDice(g, [[1, 1]]), { type: 'roll', by: 0 });   // 30, Go To Jail
  assert.deepEqual(fx(out.events, 'jail')[0], { kind: 'jail', player: 0 });
});

test('events without an animation simply carry no fx', () => {
  const g = newGame();
  g.phase = { kind: 'awaiting_end' };
  const out = step(g, { type: 'end_turn', by: 0 });
  assert.ok(out.events.every(e => e.fx === undefined));
});

test('a charge emits who paid whom, so the client need not read the log', () => {
  const g = newGame();
  g.properties[1]!.owner = 1;
  const out = step(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  const pay = fx(out.events, 'pay')[0];
  assert.deepEqual(pay, { kind: 'pay', from: 0, to: 1, amount: 2, reason: 'rent' });
});

test('a tax names the bank as the payee', () => {
  const out = step(withDice(newGame(), [[2, 2]]), { type: 'roll', by: 0 });   // Income Tax
  const pay = fx(out.events, 'pay')[0];
  assert.deepEqual(pay, { kind: 'pay', from: 0, to: null, amount: 150, reason: 'tax' });
});

test('an unaffordable charge opens a debt instead of claiming payment', () => {
  const g = newGame();
  g.players[0]!.cash = 2;
  g.properties[39]!.owner = 1;
  g.properties[39]!.houses = 5;
  g.players[0]!.pos = 38;
  const out = step(withDice(g, [[1, 0]]), { type: 'roll', by: 0 });
  assert.equal(fx(out.events, 'pay').length, 0, 'nothing was actually paid');
});

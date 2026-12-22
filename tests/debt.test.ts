import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg, newGame, apply, step } from './_fixtures.js';
import { charge } from '../src/engine/landing.js';
import { trySettle } from '../src/engine/debt.js';
import { drawCard } from '../src/engine/cards.js';

const CAMOLLIA = 1, MONTANINI = 3;

/** Player 0 owes player 1 more cash than they hold. */
function inDebt(amount = 300) {
  const s = newGame();
  s.players[0]!.cash = 50;
  s.properties[CAMOLLIA]!.owner = 0;
  s.properties[MONTANINI]!.owner = 0;
  s.phase = { kind: 'debt', debtor: 0, amount, creditor: 1 };
  return s;
}

test('mortgaging enough to cover the debt settles it automatically', () => {
  const s = apply(inDebt(60), { type: 'mortgage', by: 0, space: CAMOLLIA });   // +30 -> 80
  assert.equal(s.phase.kind, 'awaiting_end');
  assert.equal(s.players[0]!.cash, 20);
  assert.equal(s.players[1]!.cash, 1560);
});

test('a partial raise is paid over at once and leaves the rest owed', () => {
  const s = apply(inDebt(300), { type: 'mortgage', by: 0, space: CAMOLLIA });   // 50 + 30 -> all 80 paid
  assert.equal(s.players[0]!.cash, 0);
  assert.equal(s.players[1]!.cash, 1580);
  assert.deepEqual(s.phase, { kind: 'debt', debtor: 0, amount: 220, creditor: 1 });
});

test('a charge the debtor cannot cover takes all their cash immediately', () => {
  const s = newGame();
  s.players[0]!.cash = 50;
  charge(s, cfg, 0, 1, 300, []);
  assert.equal(s.players[0]!.cash, 0);
  assert.equal(s.players[1]!.cash, 1550);
  assert.deepEqual(s.phase, { kind: 'debt', debtor: 0, amount: 250, creditor: 1 });
});

test('a second debt opened while one is outstanding is queued, not lost', () => {
  const s = newGame(['Alice', 'Bob', 'Carol']);
  s.players[0]!.cash = 30;
  charge(s, cfg, 0, 1, 50, []);          // pays 30 to Bob, owes 20
  charge(s, cfg, 0, 2, 50, []);          // nothing left for Carol, owes 50
  assert.deepEqual(s.phase, {
    kind: 'debt', debtor: 0, amount: 20, creditor: 1,
    queue: [{ debtor: 0, amount: 50, creditor: 2 }],
  });
  s.players[0]!.cash = 40;               // as if raised by a sale
  trySettle(s, cfg, []);                 // 20 clears Bob, 20 goes to Carol
  assert.equal(s.players[1]!.cash, 1550);
  assert.equal(s.players[2]!.cash, 1520);
  assert.deepEqual(s.phase, { kind: 'debt', debtor: 0, amount: 30, creditor: 2 });
});

test('the birthday card queues every player who comes up short', () => {
  const s = newGame(['Alice', 'Bob', 'Carol']);
  s.players[1]!.cash = 4;
  s.players[2]!.cash = 0;
  const i = cfg.chest.findIndex(c => c.effect.kind === 'collect_each');
  s.chestDeck = [i, ...s.chestDeck.filter(x => x !== i)];
  drawCard(s, cfg, 0, 'chest', []);
  assert.equal(s.players[0]!.cash, 1504, 'Bob paid what he had at once');
  assert.deepEqual(s.phase, {
    kind: 'debt', debtor: 1, amount: 11, creditor: 0,
    queue: [{ debtor: 2, amount: 15, creditor: 0 }],
  });
  const after = apply(s, { type: 'declare_bankrupt', by: 1 });
  assert.deepEqual(after.phase, { kind: 'debt', debtor: 2, amount: 15, creditor: 0 });
});

test('clearing the last of a debt after doubles keeps the reroll', () => {
  const g = inDebt(60);
  g.pendingReroll = true;
  const s = apply(g, { type: 'mortgage', by: 0, space: CAMOLLIA });
  assert.equal(s.phase.kind, 'awaiting_roll');
});

test('a player in debt cannot roll or end their turn', () => {
  const s = inDebt();
  assert.ok(step(s, { type: 'roll', by: 0 }).events.some(e => e.error));
  assert.ok(step(s, { type: 'end_turn', by: 0 }).events.some(e => e.error));
});

test('declaring bankruptcy hands everything to the creditor', () => {
  const s = apply(inDebt(9999), { type: 'declare_bankrupt', by: 0 });
  assert.equal(s.players[0]!.bankrupt, true);
  assert.equal(s.players[0]!.cash, 0);
  assert.equal(s.properties[CAMOLLIA]!.owner, 1);
  assert.equal(s.properties[MONTANINI]!.owner, 1);
  assert.equal(s.players[1]!.cash, 1550);
});

test('bankruptcy to the bank returns properties to unowned and clears buildings', () => {
  const g = inDebt(9999);
  g.phase = { kind: 'debt', debtor: 0, amount: 9999, creditor: null };
  g.properties[CAMOLLIA]!.houses = 2;
  g.houses = 30;
  const s = apply(g, { type: 'declare_bankrupt', by: 0 });
  assert.equal(s.properties[CAMOLLIA]!.owner, null);
  assert.equal(s.properties[CAMOLLIA]!.houses, 0);
  assert.equal(s.houses, 32, 'buildings return to the supply');
});

test('bankruptcy leaving one player ends the game', () => {
  const s = apply(inDebt(9999), { type: 'declare_bankrupt', by: 0 });
  assert.deepEqual(s.phase, { kind: 'over', winner: 1 });
});

test('with three players, bankruptcy passes the turn on and play continues', () => {
  const g = newGame(['Alice', 'Bob', 'Carol']);
  g.players[0]!.cash = 0;
  g.phase = { kind: 'debt', debtor: 0, amount: 500, creditor: 1 };
  const s = apply(g, { type: 'declare_bankrupt', by: 0 });
  assert.equal(s.phase.kind, 'awaiting_roll');
  assert.equal(s.current, 1);
  assert.equal(s.players.filter(p => !p.bankrupt).length, 2);
});

test('declaring bankruptcy while solvent is rejected', () => {
  const s = newGame();
  s.phase = { kind: 'awaiting_end' };
  assert.ok(step(s, { type: 'declare_bankrupt', by: 0 }).events.some(e => e.error));
});

test('a bankrupt player is refused any further action', () => {
  const s = apply(inDebt(9999), { type: 'declare_bankrupt', by: 0 });
  assert.ok(step(s, { type: 'roll', by: 0 }).events.some(e => e.error));
});

test('a debtor who could pay by selling but refuses may still go bankrupt', () => {
  const s = apply(inDebt(60), { type: 'declare_bankrupt', by: 0 });
  assert.equal(s.players[0]!.bankrupt, true);
});

test('mortgaged properties transfer to the creditor still mortgaged', () => {
  const g = inDebt(9999);
  g.properties[CAMOLLIA]!.mortgaged = true;
  const s = apply(g, { type: 'declare_bankrupt', by: 0 });
  assert.equal(s.properties[CAMOLLIA]!.owner, 1);
  assert.equal(s.properties[CAMOLLIA]!.mortgaged, true);
});

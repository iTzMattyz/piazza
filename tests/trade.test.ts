import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, step } from './_fixtures.js';

const CAMOLLIA = 1, MONTANINI = 3;
const NOTHING = { cash: 0, spaces: [] as number[], jailCards: 0 };

function twoOwners() {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 0;
  s.properties[MONTANINI]!.owner = 1;
  s.phase = { kind: 'awaiting_end' };
  return s;
}

test('a proposed trade is stored and does not change the phase', () => {
  const s = apply(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA] }, want: { ...NOTHING, spaces: [MONTANINI] },
  });
  assert.equal(s.trades.length, 1);
  assert.equal(s.trades[0]!.id, 1);
  assert.equal(s.phase.kind, 'awaiting_end');
});

test('accepting swaps properties and cash', () => {
  let s = apply(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA], cash: 100 }, want: { ...NOTHING, spaces: [MONTANINI] },
  });
  s = apply(s, { type: 'accept_trade', by: 1, id: 1 });
  assert.equal(s.properties[CAMOLLIA]!.owner, 1);
  assert.equal(s.properties[MONTANINI]!.owner, 0);
  assert.equal(s.players[0]!.cash, 1400);
  assert.equal(s.players[1]!.cash, 1600);
  assert.equal(s.trades.length, 0);
});

test('only the recipient can accept', () => {
  const s = apply(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA] }, want: { ...NOTHING, spaces: [MONTANINI] },
  });
  assert.ok(step(s, { type: 'accept_trade', by: 0, id: 1 }).events.some(e => e.error));
});

test('either party can reject and the offer disappears', () => {
  let s = apply(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA] }, want: { ...NOTHING, spaces: [MONTANINI] },
  });
  s = apply(s, { type: 'reject_trade', by: 0, id: 1 });
  assert.equal(s.trades.length, 0);
});

test('offering a property you do not own is rejected', () => {
  assert.ok(step(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [MONTANINI] }, want: NOTHING,
  }).events.some(e => e.error && /own/i.test(e.line!.key)));
});

test('offering more cash than you hold is rejected', () => {
  assert.ok(step(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, cash: 99999 }, want: NOTHING,
  }).events.some(e => e.error && /cash/i.test(e.line!.key)));
});

test('trading a property with buildings anywhere in its group is rejected', () => {
  const s = twoOwners();
  s.properties[MONTANINI]!.owner = 0;
  s.properties[MONTANINI]!.houses = 1;
  assert.ok(step(s, {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA] }, want: NOTHING,
  }).events.some(e => e.error && /building/i.test(e.line!.key)));
});

test('a trade that became invalid before acceptance is refused', () => {
  const s = apply(twoOwners(), {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, cash: 1000 }, want: { ...NOTHING, spaces: [MONTANINI] },
  });
  s.players[0]!.cash = 10;
  assert.ok(step(s, { type: 'accept_trade', by: 1, id: 1 }).events.some(e => e.error));
});

test('jail cards can be traded', () => {
  const g = twoOwners();
  g.players[0]!.jailCards = 1;
  let s = apply(g, {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, jailCards: 1 }, want: { ...NOTHING, cash: 50 },
  });
  s = apply(s, { type: 'accept_trade', by: 1, id: 1 });
  assert.equal(s.players[0]!.jailCards, 0);
  assert.equal(s.players[1]!.jailCards, 1);
  assert.equal(s.players[0]!.cash, 1550);
});

test('a debtor may still trade to raise cash', () => {
  const s = twoOwners();
  s.phase = { kind: 'debt', debtor: 0, amount: 500, creditor: 1 };
  const out = step(s, {
    type: 'propose_trade', by: 0, to: 1,
    give: { ...NOTHING, spaces: [CAMOLLIA] }, want: { ...NOTHING, cash: 500 },
  });
  assert.ok(!out.events.some(e => e.error));
});

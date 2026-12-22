import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, step } from './_fixtures.js';

const CAMOLLIA = 1, MONTANINI = 3;

function owner() {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 0;
  s.phase = { kind: 'awaiting_end' };
  return s;
}

test('mortgaging pays the mortgage value', () => {
  const s = apply(owner(), { type: 'mortgage', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.mortgaged, true);
  assert.equal(s.players[0]!.cash, 1530);
});

test('mortgaging twice is rejected', () => {
  const s = apply(owner(), { type: 'mortgage', by: 0, space: CAMOLLIA });
  assert.ok(step(s, { type: 'mortgage', by: 0, space: CAMOLLIA }).events.some(e => e.error));
});

test('mortgaging a property with buildings is rejected', () => {
  const s = owner();
  s.properties[CAMOLLIA]!.houses = 1;
  assert.ok(step(s, { type: 'mortgage', by: 0, space: CAMOLLIA }).events.some(e => e.error && /building/i.test(e.line!.key)));
});

test('mortgaging is rejected when any property in the group has buildings', () => {
  const s = owner();
  s.properties[MONTANINI]!.owner = 0;
  s.properties[MONTANINI]!.houses = 2;
  assert.ok(step(s, { type: 'mortgage', by: 0, space: CAMOLLIA }).events.some(e => e.error && /group/i.test(e.line!.key)));
});

test('unmortgaging costs the mortgage value plus interest', () => {
  let s = apply(owner(), { type: 'mortgage', by: 0, space: CAMOLLIA });
  s = apply(s, { type: 'unmortgage', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.mortgaged, false);
  assert.equal(s.players[0]!.cash, 1497);   // 1500 + 30 - 33
});

test('unmortgaging without the cash is rejected', () => {
  const s = apply(owner(), { type: 'mortgage', by: 0, space: CAMOLLIA });
  s.players[0]!.cash = 5;
  assert.ok(step(s, { type: 'unmortgage', by: 0, space: CAMOLLIA }).events.some(e => e.error && /afford/i.test(e.line!.key)));
});

test('you cannot mortgage a property you do not own', () => {
  assert.ok(step(owner(), { type: 'mortgage', by: 1, space: CAMOLLIA }).events.some(e => e.error));
});

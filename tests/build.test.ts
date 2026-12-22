import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, step } from './_fixtures.js';

const CAMOLLIA = 1, MONTANINI = 3, ANGEL = 6;

/** Player 0 owns the whole brown group and is in their build phase. */
function brownOwner() {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 0;
  s.properties[MONTANINI]!.owner = 0;
  s.phase = { kind: 'awaiting_end' };
  return s;
}

/** Build up to four houses on both brown properties. */
function fullyBuilt() {
  let s = brownOwner();
  for (let i = 0; i < 4; i++) {
    s = apply(s, { type: 'build', by: 0, space: CAMOLLIA }, { type: 'build', by: 0, space: MONTANINI });
  }
  return s;
}

test('building on a complete group costs house_cost and consumes supply', () => {
  const s = apply(brownOwner(), { type: 'build', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.houses, 1);
  assert.equal(s.players[0]!.cash, 1450);
  assert.equal(s.houses, 31);
});

test('building without the full group is rejected', () => {
  const s = newGame();
  s.properties[ANGEL]!.owner = 0;
  s.phase = { kind: 'awaiting_end' };
  assert.ok(step(s, { type: 'build', by: 0, space: ANGEL }).events.some(e => e.error && /group/i.test(e.line!.key)));
});

test('even build rule blocks a second house before the sibling has one', () => {
  const s = apply(brownOwner(), { type: 'build', by: 0, space: CAMOLLIA });
  assert.ok(step(s, { type: 'build', by: 0, space: CAMOLLIA }).events.some(e => e.error && /even/i.test(e.line!.key)));
});

test('the fifth house is a hotel and returns four houses to the bank', () => {
  let s = fullyBuilt();
  assert.equal(s.houses, 24);
  s = apply(s, { type: 'build', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.houses, 5);
  assert.equal(s.houses, 28, 'four houses go back to the bank');
  assert.equal(s.hotels, 11);
});

test('building past a hotel is rejected', () => {
  let s = fullyBuilt();
  s = apply(s, { type: 'build', by: 0, space: CAMOLLIA }, { type: 'build', by: 0, space: MONTANINI });
  assert.ok(step(s, { type: 'build', by: 0, space: CAMOLLIA }).events.some(e => e.error));
});

test('an exhausted house supply blocks building', () => {
  const s = brownOwner();
  s.houses = 0;
  assert.ok(step(s, { type: 'build', by: 0, space: CAMOLLIA }).events.some(e => e.error && /supply/i.test(e.line!.key)));
});

test('building on a mortgaged group is rejected', () => {
  const s = brownOwner();
  s.properties[MONTANINI]!.mortgaged = true;
  assert.ok(step(s, { type: 'build', by: 0, space: CAMOLLIA }).events.some(e => e.error && /mortgag/i.test(e.line!.key)));
});

test('you cannot build with less cash than the house costs', () => {
  const s = brownOwner();
  s.players[0]!.cash = 10;
  assert.ok(step(s, { type: 'build', by: 0, space: CAMOLLIA }).events.some(e => e.error && /afford/i.test(e.line!.key)));
});

test('selling a house refunds half the cost and restores supply', () => {
  let s = apply(brownOwner(), { type: 'build', by: 0, space: CAMOLLIA });
  s = apply(s, { type: 'sell_house', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.houses, 0);
  assert.equal(s.players[0]!.cash, 1475);
  assert.equal(s.houses, 32);
});

test('selling a hotel takes four houses back out of supply', () => {
  let s = apply(fullyBuilt(), { type: 'build', by: 0, space: CAMOLLIA });
  const houses = s.houses;
  s = apply(s, { type: 'sell_house', by: 0, space: CAMOLLIA });
  assert.equal(s.properties[CAMOLLIA]!.houses, 4);
  assert.equal(s.houses, houses - 4);
  assert.equal(s.hotels, 12);
});

test('selling a hotel is rejected when the supply cannot cover four houses', () => {
  const s = apply(fullyBuilt(), { type: 'build', by: 0, space: CAMOLLIA });
  s.houses = 2;
  assert.ok(step(s, { type: 'sell_house', by: 0, space: CAMOLLIA }).events.some(e => e.error && /supply/i.test(e.line!.key)));
});

test('another player cannot build on your property', () => {
  assert.ok(step(brownOwner(), { type: 'build', by: 1, space: CAMOLLIA }).events.some(e => e.error));
});

test('building emits a build fx at the new level', () => {
  const { events } = step(brownOwner(), { type: 'build', by: 0, space: CAMOLLIA });
  const fx = events.map(e => e.fx).find(f => f?.kind === 'build');
  assert.deepEqual(fx, { kind: 'build', space: CAMOLLIA, houses: 1 });
});

test('the hotel that replaces four houses reports level five', () => {
  const { events } = step(fullyBuilt(), { type: 'build', by: 0, space: CAMOLLIA });
  const fx = events.map(e => e.fx).find(f => f?.kind === 'build');
  assert.deepEqual(fx, { kind: 'build', space: CAMOLLIA, houses: 5 });
});

test('selling emits the level it fell back to', () => {
  const s = apply(brownOwner(), { type: 'build', by: 0, space: CAMOLLIA },
                                { type: 'build', by: 0, space: MONTANINI });
  const { events } = step(s, { type: 'sell_house', by: 0, space: CAMOLLIA });
  const fx = events.map(e => e.fx).find(f => f?.kind === 'build');
  assert.deepEqual(fx, { kind: 'build', space: CAMOLLIA, houses: 0 });
});

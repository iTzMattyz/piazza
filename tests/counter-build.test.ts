import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, cfg, newGame, step } from './_fixtures.js';
import { reduce } from '../src/engine/reduce.js';

const NONE = { cash: 0, spaces: [], jailCards: 0 };

test('a counter-offer replaces the offer it answers', () => {
  let s = newGame();
  s.properties[1]!.owner = 1;
  s = apply(s, { type: 'propose_trade', by: 0, to: 1, give: { ...NONE, cash: 50 }, want: { ...NONE, spaces: [1] } });
  const first = s.trades[0]!.id;
  s = apply(s, {
    type: 'propose_trade', by: 1, to: 0, give: { ...NONE, spaces: [1] }, want: { ...NONE, cash: 90 }, replaces: first,
  });
  assert.equal(s.trades.length, 1);
  assert.equal(s.trades[0]!.from, 1);
  assert.equal(s.trades[0]!.want.cash, 90);
});

test('you can only counter an offer made to you', () => {
  let s = newGame(['A', 'B', 'C']);
  s = apply(s, { type: 'propose_trade', by: 0, to: 1, give: { ...NONE, cash: 10 }, want: NONE });
  const out = step(s, { type: 'propose_trade', by: 2, to: 0, give: { ...NONE, cash: 5 }, want: NONE, replaces: s.trades[0]!.id });
  assert.ok(out.events.some(e => e.error));
});

/** Player 0 holds both browns, on their own turn, before rolling. */
function browns() {
  const s = newGame();
  s.properties[1]!.owner = 0;
  s.properties[3]!.owner = 0;
  return s;
}

test('building before the roll is refused by default', () => {
  assert.ok(step(browns(), { type: 'build', by: 0, space: 1 }).events.some(e => e.error));
});

test('a jailed player can build before rolling', () => {
  const s = browns();
  s.players[0]!.inJail = true;
  s.players[0]!.pos = 10;
  assert.equal(apply(s, { type: 'build', by: 0, space: 1 }).properties[1]!.houses, 1);
});

test('build_before_roll lets anyone build before the dice', () => {
  const rules = { ...cfg, rules: { ...cfg.rules, build_before_roll: true } };
  const out = reduce(browns(), { type: 'build', by: 0, space: 1 }, rules);
  assert.ok(!out.events.some(e => e.error));
  assert.equal(out.state.properties[1]!.houses, 1);
});

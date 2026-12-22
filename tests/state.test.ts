import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import { createInitialState } from '../src/engine/state.js';

const cfg = loadPreset('configs/siena', 'siena');
const seats = [{ name: 'Alice', token: 'Dog' }, { name: 'Bob', token: 'Car' }];

test('every player starts on GO with the configured cash', () => {
  const s = createInitialState(cfg, seats, 1);
  assert.equal(s.players.length, 2);
  assert.ok(s.players.every(p => p.cash === 1500 && p.pos === 0 && !p.inJail && !p.bankrupt));
  assert.equal(s.players[0]!.name, 'Alice');
});

test('the game starts with player 0 awaiting a roll', () => {
  const s = createInitialState(cfg, seats, 1);
  assert.equal(s.current, 0);
  assert.equal(s.phase.kind, 'awaiting_roll');
});

test('no property is owned and building supply is full', () => {
  const s = createInitialState(cfg, seats, 1);
  assert.ok(Object.values(s.properties).every(p => p.owner === null && p.houses === 0 && !p.mortgaged));
  assert.equal(s.houses, 32);
  assert.equal(s.hotels, 12);
});

test('decks hold one index per card and are shuffled deterministically', () => {
  const a = createInitialState(cfg, seats, 7);
  const b = createInitialState(cfg, seats, 7);
  const c = createInitialState(cfg, seats, 8);
  assert.equal(a.chanceDeck.length, 14);
  assert.deepEqual([...a.chanceDeck].sort((x, y) => x - y), [...Array(14).keys()]);
  assert.deepEqual(a.chanceDeck, b.chanceDeck);
  assert.notDeepEqual(a.chanceDeck, c.chanceDeck);
});

test('rejects fewer players than min_players', () => {
  assert.throws(() => createInitialState(cfg, [{ name: 'Solo', token: 'Dog' }], 1), /min_players/);
});

test('rejects more players than max_players', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ name: `P${i}`, token: 'Dog' }));
  assert.throws(() => createInitialState(cfg, many, 1), /max_players/);
});

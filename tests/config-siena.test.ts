import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';

test('the shipped Siena preset loads', () => {
  const cfg = loadPreset('configs/siena', 'siena');
  assert.equal(cfg.board.length, 40);
  assert.equal(cfg.rules.starting_money, 1500);
});

test('Siena board matches the standard layout at key indices', () => {
  const { board } = loadPreset('configs/siena', 'siena');
  assert.equal(board[0]!.name, 'GO');
  assert.equal(board[10]!.type, 'jail');
  assert.equal(board[20]!.type, 'freeparking');
  assert.equal(board[30]!.type, 'gotojail');
  const campo = board[39]!;
  assert.equal(campo.type, 'property');
  if (campo.type !== 'property') throw new Error('unreachable');
  assert.equal(campo.price, 400);
  assert.deepEqual(campo.rent, [50, 200, 600, 1400, 1700, 2000]);
});

test('Siena has 4 rails, 2 utilities and 8 colour groups', () => {
  const { board } = loadPreset('configs/siena', 'siena');
  assert.equal(board.filter(s => s.type === 'rail').length, 4);
  assert.equal(board.filter(s => s.type === 'utility').length, 2);
  const groups = new Set(board.flatMap(s => (s.type === 'property' ? [s.group] : [])));
  assert.equal(groups.size, 8);
});

test('Siena decks have 14 cards each', () => {
  const cfg = loadPreset('configs/siena', 'siena');
  assert.equal(cfg.chance.length, 14);
  assert.equal(cfg.chest.length, 14);
});

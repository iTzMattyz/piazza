import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg, newGame } from './_fixtures.js';
import { rentFor } from '../src/engine/rent.js';

const CAMOLLIA = 1;        // brown, rent [2,10,30,90,160,250]
const MONTANINI = 3;     // brown
const KINGS_CROSS = 5;     // rail, rent [25,50,100,200]
const MARYLEBONE = 15;     // rail
const ELECTRIC = 12;       // utility, dice_multiplier [4,10]
const WATER = 28;          // utility

test('unowned property costs nothing', () => {
  assert.equal(rentFor(newGame(), cfg, CAMOLLIA, [3, 4]), 0);
});

test('base rent applies for a partial group', () => {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  assert.equal(rentFor(s, cfg, CAMOLLIA, [3, 4]), 2);
});

test('a complete undeveloped group doubles rent', () => {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  s.properties[MONTANINI]!.owner = 1;
  assert.equal(rentFor(s, cfg, CAMOLLIA, [3, 4]), 4);
});

test('houses use the rent tier and are not doubled', () => {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  s.properties[MONTANINI]!.owner = 1;
  s.properties[CAMOLLIA]!.houses = 3;
  assert.equal(rentFor(s, cfg, CAMOLLIA, [3, 4]), 90);
});

test('a hotel uses the top tier', () => {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  s.properties[CAMOLLIA]!.houses = 5;
  assert.equal(rentFor(s, cfg, CAMOLLIA, [3, 4]), 250);
});

test('a mortgaged property earns nothing', () => {
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  s.properties[CAMOLLIA]!.mortgaged = true;
  assert.equal(rentFor(s, cfg, CAMOLLIA, [3, 4]), 0);
});

test('rail rent scales with how many rails the owner holds', () => {
  const s = newGame();
  s.properties[KINGS_CROSS]!.owner = 1;
  assert.equal(rentFor(s, cfg, KINGS_CROSS, [3, 4]), 25);
  s.properties[MARYLEBONE]!.owner = 1;
  assert.equal(rentFor(s, cfg, KINGS_CROSS, [3, 4]), 50);
});

test('utility rent is the dice total times the multiplier for the count owned', () => {
  const s = newGame();
  s.properties[ELECTRIC]!.owner = 1;
  assert.equal(rentFor(s, cfg, ELECTRIC, [3, 4]), 28);   // 7 * 4
  s.properties[WATER]!.owner = 1;
  assert.equal(rentFor(s, cfg, ELECTRIC, [3, 4]), 70);   // 7 * 10
});

test('rentMultiplier from a card multiplies the result', () => {
  const s = newGame();
  s.properties[KINGS_CROSS]!.owner = 1;
  s.rentMultiplier = 2;
  assert.equal(rentFor(s, cfg, KINGS_CROSS, [3, 4]), 50);
});

test('double_rent_full_set = false disables the full-set bonus', () => {
  const noDouble = { ...cfg, rules: { ...cfg.rules, double_rent_full_set: false } };
  const s = newGame();
  s.properties[CAMOLLIA]!.owner = 1;
  s.properties[MONTANINI]!.owner = 1;
  assert.equal(rentFor(s, noDouble, CAMOLLIA, [3, 4]), 2);
});

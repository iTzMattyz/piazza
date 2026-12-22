import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextInt, rollDie, shuffle } from '../src/engine/rng.js';

test('same seed produces the same sequence', () => {
  const a: number[] = [];
  const b: number[] = [];
  let ra = 42, rb = 42;
  for (let i = 0; i < 10; i++) { const [r, v] = nextInt(ra, 100); ra = r; a.push(v); }
  for (let i = 0; i < 10; i++) { const [r, v] = nextInt(rb, 100); rb = r; b.push(v); }
  assert.deepEqual(a, b);
});

test('different seeds diverge', () => {
  const [, x] = nextInt(1, 1000);
  const [, y] = nextInt(2, 1000);
  assert.notEqual(x, y);
});

test('nextInt stays within range', () => {
  let r = 7;
  for (let i = 0; i < 1000; i++) {
    const [next, v] = nextInt(r, 6);
    r = next;
    assert.ok(v >= 0 && v < 6, `out of range: ${v}`);
  }
});

test('rollDie returns 1..6 and eventually hits every face', () => {
  let r = 99;
  const seen = new Set<number>();
  for (let i = 0; i < 1000; i++) { const [next, v] = rollDie(r); r = next; seen.add(v); }
  assert.deepEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
});

test('shuffle returns a permutation and does not mutate the input', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const [, out] = shuffle(123, input);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...out].sort((a, b) => a - b), input);
});

test('shuffle actually reorders for some seed', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const [, out] = shuffle(2024, input);
  assert.notDeepEqual(out, input);
});

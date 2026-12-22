import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridPos } from '../web/src/Board.tsx';

test('the four corners land in the four corners', () => {
  assert.deepEqual(gridPos(0), { row: 11, col: 11 });   // GO
  assert.deepEqual(gridPos(10), { row: 11, col: 1 });   // Jail
  assert.deepEqual(gridPos(20), { row: 1, col: 1 });    // Free Parking
  assert.deepEqual(gridPos(30), { row: 1, col: 11 });   // Go To Jail
});

test('every space gets a unique perimeter cell', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const { row, col } = gridPos(i);
    assert.ok(row >= 1 && row <= 11 && col >= 1 && col <= 11, `off grid at ${i}`);
    assert.ok(row === 1 || row === 11 || col === 1 || col === 11, `not on the perimeter at ${i}`);
    const key = `${row},${col}`;
    assert.ok(!seen.has(key), `two spaces share cell ${key}`);
    seen.add(key);
  }
  assert.equal(seen.size, 40);
});

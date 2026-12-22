import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawsBadDice, PIPS, PLACE, showFace } from '../web/src/dice.ts';

type Vec = [number, number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Rotate a vector about an axis, matching the CSS rotateX / rotateY sign. */
function rot(axis: 'x' | 'y', deg: number, [x, y, z]: Vec): Vec {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return axis === 'x' ? [x, y * c - z * s, y * s + z * c] : [x * c + z * s, y, -x * s + z * c];
}

/** Where a face's outward normal ends up once the whole cube is turned. */
function normalOf(face: number, cube: [number, number]): Vec {
  const [axis, deg] = PLACE[face]!;
  const placed = rot(axis, deg, [0, 0, 1]);      // the face onto the cube
  // CSS composes `rotateX(a) rotateY(b)` as Rx·Ry, so Ry is what touches the
  // face first — the rightmost function is the innermost.
  return rot('x', cube[0], rot('y', cube[1], placed));
}

const close = (a: Vec, b: Vec) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-9);

test('every face has as many pips as its number', () => {
  for (let n = 1; n <= 6; n++) assert.equal(PIPS[n]!.length, n, `face ${n}`);
});

test('pips only ever land in the nine cells, and never twice in one', () => {
  for (let n = 1; n <= 6; n++) {
    const cells = PIPS[n]!;
    assert.equal(new Set(cells).size, cells.length, `face ${n} repeats a cell`);
    assert.ok(cells.every(c => c >= 0 && c < 9), `face ${n} is off the grid`);
  }
});

test('opposite faces sum to seven', () => {
  for (const [a, b] of [[1, 6], [2, 5], [3, 4]]) {
    const na = normalOf(a!, [0, 0]);
    const nb = normalOf(b!, [0, 0]);
    assert.ok(close(nb, na.map(v => -v) as Vec), `${a} and ${b} are not back to back`);
  }
});

test('the six faces point six different ways', () => {
  const seen = new Set<string>();
  for (let n = 1; n <= 6; n++) {
    seen.add(normalOf(n, [0, 0]).map(v => Math.round(v)).join(','));
  }
  assert.equal(seen.size, 6);
});

// The one that actually catches a sign slip: a die told to show 2 must present
// the face with two pips, not the one opposite it.
test('showFace turns each face to the front', () => {
  for (let n = 1; n <= 6; n++) {
    assert.ok(close(normalOf(n, showFace(n)), [0, 0, 1]), `face ${n} is not facing the viewer`);
  }
});

test('whole extra revolutions do not change which face is shown', () => {
  for (let n = 1; n <= 6; n++) {
    const [x, y] = showFace(n);
    const spun = normalOf(n, [x + 3 * 360, y + 3 * 360]);
    assert.ok(close(spun, [0, 0, 1]), `face ${n} drifts after a tumble`);
  }
});

test('the badly drawn dice find their target and nobody else', () => {
  for (const name of ['Gino', 'gino', 'Paolo', 'PAOLI', 'Gino Paoli', ' luigino ']) {
    assert.ok(drawsBadDice(name), name);
  }
  for (const name of ['Alice', 'Bob', 'Paola', 'Gina', '', undefined, null]) {
    assert.ok(!drawsBadDice(name), String(name));
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD, BOARD_TOP, CORNER, DIE, SLAB, TILE_W, HALF, INNER, restY,
  tileTransform, spaceAtPoint, houseSlots, fanOffset, hopArc, jailSpot,
  faceNormal, diceEuler, clampCamera, POLAR_MIN, POLAR_MAX, DIST_MIN, DIST_MAX,
} from '../web/src/three/layout.ts';

const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) < eps, `${a} !== ${b}`);

test('the ring is made of nine tiles and two corners a side', () => {
  near(2 * CORNER + 9 * TILE_W, BOARD);
  near(HALF, BOARD / 2);
  near(INNER, HALF - CORNER);
});

test('GO is the bottom-right corner and the corners are square', () => {
  const go = tileTransform(0);
  near(go.x, HALF - CORNER / 2);
  near(go.z, HALF - CORNER / 2);
  for (const i of [0, 10, 20, 30]) {
    const t = tileTransform(i);
    near(t.w, CORNER);
    near(t.d, CORNER);
  }
});

test('every tile centre sits on the ring, not in the field and not off the board', () => {
  for (let i = 0; i < 40; i++) {
    const t = tileTransform(i);
    const onRing = Math.abs(t.x) > INNER - 1e-9 || Math.abs(t.z) > INNER - 1e-9;
    assert.ok(onRing, `space ${i} centre is in the middle of the board`);
    assert.ok(Math.abs(t.x) < HALF && Math.abs(t.z) < HALF, `space ${i} is off the board`);
  }
});

test('each edge prints its faces at its own quarter turn', () => {
  const q = (i: number) => Math.round(tileTransform(i).rotY / (Math.PI / 2)) & 3;
  assert.equal(q(5), q(0));     // the bottom edge shares GO's orientation
  assert.equal(q(15), q(10));   // left
  assert.equal(q(25), q(20));   // top
  assert.equal(q(35), q(30));   // right
  assert.equal(new Set([q(0), q(10), q(20), q(30)]).size, 4);
});

test('a tile centre picks its own space back out, all forty of them', () => {
  for (let i = 0; i < 40; i++) {
    const t = tileTransform(i);
    assert.equal(spaceAtPoint(t.x, t.z), i, `space ${i} did not round-trip`);
  }
});

test('picking near a tile edge still lands on that tile', () => {
  for (let i = 0; i < 40; i++) {
    const t = tileTransform(i);
    const dx = t.w / 2 - 0.02, dz = t.d / 2 - 0.02;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      assert.equal(spaceAtPoint(t.x + sx * dx, t.z + sz * dz), i, `corner of space ${i}`);
    }
  }
});

test('the middle of the board and the table around it are not spaces', () => {
  assert.equal(spaceAtPoint(0, 0), null);
  assert.equal(spaceAtPoint(INNER - 0.1, INNER - 0.1), null);
  assert.equal(spaceAtPoint(HALF + 0.5, 0), null);
  assert.equal(spaceAtPoint(0, -HALF - 0.5), null);
});

test('house slots stay inside their tile and on the field side of it', () => {
  for (const i of [1, 3, 6, 11, 19, 21, 29, 31, 39]) {
    const t = tileTransform(i);
    for (const n of [1, 2, 3, 4, 5]) {
      const slots = houseSlots(i, n);
      assert.equal(slots.length, n === 5 ? 1 : n);
      for (const s of slots) {
        assert.ok(Math.abs(s.x - t.x) <= t.w / 2, `space ${i}: house off the tile in x`);
        assert.ok(Math.abs(s.z - t.z) <= t.d / 2, `space ${i}: house off the tile in z`);
        // Nearer the middle of the board than the tile's own centre.
        assert.ok(Math.hypot(s.x, s.z) < Math.hypot(t.x, t.z), `space ${i}: house on the outer edge`);
      }
    }
  }
});

test('a hotel is one building in the middle of the tile', () => {
  const t = tileTransform(6);
  const [hotel] = houseSlots(6, 5);
  near(hotel!.x, houseSlots(6, 1)[0]!.x);
  assert.ok(Math.abs(hotel!.z - t.z) < t.d / 2);
});

test('nothing is built on an undeveloped space', () => {
  assert.deepEqual(houseSlots(6, 0), []);
});

test('tokens sharing a space fan out to distinct places', () => {
  const seen = new Set<string>();
  for (let n = 0; n < 8; n++) {
    const o = fanOffset(n, 8);
    assert.ok(Math.abs(o.x) < CORNER / 2 && Math.abs(o.z) < CORNER / 2);
    seen.add(`${o.x.toFixed(4)},${o.z.toFixed(4)}`);
  }
  assert.equal(seen.size, 8);
});

test('a lone token sits on the middle of its space', () => {
  const o = fanOffset(0, 1);
  near(o.x, 0);
  near(o.z, 0);
});

test('a hop leaves the ground, peaks in the middle and lands flat', () => {
  const from = { x: 0, z: 0 }, to = { x: 2, z: 0 };
  const a = hopArc(from, to, 0), mid = hopArc(from, to, 0.5), b = hopArc(from, to, 1);
  near(a.x, 0); near(a.y, 0); near(b.x, 2); near(b.y, 0);
  near(mid.x, 1);
  assert.ok(mid.y > 0.2, 'the token never left the board');
  for (let t = 0; t <= 1.0001; t += 0.1) assert.ok(hopArc(from, to, t).y >= -1e-9);
});

test('opposite faces of the die sum to seven', () => {
  for (let v = 1; v <= 6; v++) {
    const n = faceNormal(v), o = faceNormal(7 - v);
    near(n[0], -o[0]); near(n[1], -o[1]); near(n[2], -o[2]);
  }
});

test('each value has a rotation that puts its own face up', () => {
  // XYZ-order Euler, applied the way three.js applies it.
  const rot = (e: [number, number, number], v: [number, number, number]) => {
    const [rx, ry, rz] = e;
    let [x, y, z] = v;
    [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
    [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
    [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
    return [x, y, z] as [number, number, number];
  };
  for (let v = 1; v <= 6; v++) {
    const up = rot(diceEuler(v), faceNormal(v));
    near(up[0], 0, 1e-9); near(up[1], 1, 1e-9); near(up[2], 0, 1e-9);
  }
});

test('the printed surface is the top of the slab, not its middle', () => {
  near(BOARD_TOP, SLAB);
});

test('a die at rest sits on the board rather than inside it', () => {
  // This is the bug the dice shipped with: the animation kept its own copy of
  // the board height and settled them half-buried.
  near(restY(DIE) - DIE / 2, BOARD_TOP);
  assert.ok(restY(DIE) > BOARD_TOP, 'the die is under the surface');
});

test('a hopping token never dips below the board', () => {
  const from = { x: 0, z: 0 }, to = { x: 1.2, z: 0 };
  for (let t = 0; t <= 1.0001; t += 0.05) {
    assert.ok(BOARD_TOP + hopArc(from, to, t).y >= BOARD_TOP - 1e-9);
  }
});

test('the camera cannot go under the table or through the board', () => {
  assert.equal(clampCamera(0, 100).polar, POLAR_MIN);
  assert.equal(clampCamera(Math.PI, 100).polar, POLAR_MAX);
  assert.equal(clampCamera(1, 0).distance, DIST_MIN);
  assert.equal(clampCamera(1, 1e6).distance, DIST_MAX);
  const ok = clampCamera(1, 20);
  near(ok.polar, 1);
  near(ok.distance, 20);
});

test('in jail stands nearer the middle of the board than just visiting', () => {
  const d = (v: { x: number; z: number }) => Math.hypot(v.x, v.z);
  for (let n = 0; n < 8; n++) {
    assert.ok(d(jailSpot(10, n, true)) < d(jailSpot(10, 0, false)), `prisoner ${n}`);
    assert.equal(spaceAtPoint(jailSpot(10, n, true).x, jailSpot(10, n, true).z), 10);
    assert.equal(spaceAtPoint(jailSpot(10, n, false).x, jailSpot(10, n, false).z), 10);
  }
});

/**
 * Where everything sits on the 3D board, as plain numbers.
 *
 * This module imports nothing — not even three — so the node test runner can
 * check the geometry without a GPU. The scene turns these numbers into meshes;
 * it never works any of them out for itself.
 *
 * Y is up. The board is centred on the origin and +Z is the bottom edge, where
 * GO sits and where the local player is put by default.
 *
 * Unlike the flat board's `gridPos`, which lays 40 equal squares on an 11x11
 * grid, this uses a real board's proportions: square corners and narrower edge
 * tiles. The two views only have to agree on which index is which space, not on
 * where it is drawn.
 */

export const BOARD = 15.5;
export const CORNER = 2.2;
/** How thick the board is, and therefore where its printed surface sits. */
export const SLAB = 0.44;
/**
 * The y everything on the board stands on. It lives here, with the rest of the
 * geometry, because it used to live in two places: the scene raised the printed
 * surface to the top of the slab and the animations kept the old value, which
 * left the dice and every hopping token half-buried in the board.
 */
export const BOARD_TOP = SLAB;
/** A die's edge length. */
export const DIE = 0.52;
export const TILE_W = (BOARD - 2 * CORNER) / 9;
export const HALF = BOARD / 2;
export const INNER = HALF - CORNER;

export type Vec2 = { x: number; z: number };
export type TileTransform = {
  x: number; z: number;
  /** Rotation about Y that turns the printed face the right way up for its edge. */
  rotY: number;
  /** Axis-aligned extents, so picking and house slots need no trigonometry. */
  w: number; d: number;
};

const Q = Math.PI / 2;
/** Distance from the board's centre line to a corner tile's centre. */
const CMID = HALF - CORNER / 2;
/** Centre of the k-th (1-based) edge tile, measured along its edge from +INNER. */
const along = (k: number) => INNER - (k - 0.5) * TILE_W;

export function tileTransform(i: number): TileTransform {
  const edgeTile = { w: TILE_W, d: CORNER };
  const sideTile = { w: CORNER, d: TILE_W };
  if (i === 0) return { x: CMID, z: CMID, rotY: 0, w: CORNER, d: CORNER };
  if (i < 10) return { x: along(i), z: CMID, rotY: 0, ...edgeTile };
  if (i === 10) return { x: -CMID, z: CMID, rotY: Q, w: CORNER, d: CORNER };
  if (i < 20) return { x: -CMID, z: along(i - 10), rotY: Q, ...sideTile };
  if (i === 20) return { x: -CMID, z: -CMID, rotY: 2 * Q, w: CORNER, d: CORNER };
  if (i < 30) return { x: -along(i - 20), z: -CMID, rotY: 2 * Q, ...edgeTile };
  if (i === 30) return { x: CMID, z: -CMID, rotY: 3 * Q, w: CORNER, d: CORNER };
  return { x: CMID, z: -along(i - 30), rotY: 3 * Q, ...sideTile };
}

/**
 * Which space a point on the board's top face belongs to, or null for the
 * middle of the board and for the table around it. Pure arithmetic rather than
 * forty collision meshes: the scene raycasts one plane and asks this.
 */
export function spaceAtPoint(x: number, z: number): number | null {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return null;
  const outX = Math.abs(x) >= INNER, outZ = Math.abs(z) >= INNER;
  if (!outX && !outZ) return null;

  if (outX && outZ) {
    if (x > 0 && z > 0) return 0;
    if (x < 0 && z > 0) return 10;
    if (x < 0 && z < 0) return 20;
    return 30;
  }
  // Counts tiles from the start of the edge. The ring is nine tiles long, and a
  // point exactly on the far seam is pulled back into the last of them.
  const band = (v: number) => Math.min(8, Math.max(0, Math.floor((INNER - v) / TILE_W)));
  if (z >= INNER) return 1 + band(x);
  if (x <= -INNER) return 11 + band(z);
  if (z <= -INNER) return 21 + band(-x);
  return 31 + band(-z);
}

/** The unit vector from a tile toward the middle of the board. */
function inward(i: number): Vec2 {
  if (i === 0 || i === 10 || i === 20 || i === 30) {
    const t = tileTransform(i);
    return { x: -Math.sign(t.x), z: -Math.sign(t.z) };
  }
  if (i < 10) return { x: 0, z: -1 };
  if (i < 20) return { x: 1, z: 0 };
  if (i < 30) return { x: 0, z: 1 };
  return { x: -1, z: 0 };
}

/** How far in from the tile's inner edge a building stands. */
const HOUSE_INSET = 0.34;

/**
 * Where the buildings on a space stand: a row of up to four houses along the
 * tile's inner edge, or a single hotel in the middle of it. `n` is the level the
 * property is at, so 5 means a hotel and returns one slot.
 */
export function houseSlots(i: number, n: number): Vec2[] {
  if (n <= 0) return [];
  const t = tileTransform(i);
  const dir = inward(i);
  // The tile's extent along the inward axis, and along its own edge.
  const depth = dir.x !== 0 ? t.w : t.d;
  const width = dir.x !== 0 ? t.d : t.w;
  const push = depth / 2 - HOUSE_INSET;
  const base = { x: t.x + dir.x * push, z: t.z + dir.z * push };
  if (n >= 5) return [base];

  const edge = { x: -dir.z, z: dir.x };          // along the tile's edge
  const gap = Math.min(width / 4.4, 0.34);
  return Array.from({ length: n }, (_, k) => {
    const off = (k - (n - 1) / 2) * gap;
    return { x: base.x + edge.x * off, z: base.z + edge.z * off };
  });
}

/**
 * Tile-local offsets so several tokens on one space fan out instead of hiding
 * each other, in the same spirit as the flat board's FAN table.
 */
const FAN: readonly Vec2[] = [
  { x: -0.26, z: -0.26 }, { x: 0.26, z: -0.26 }, { x: -0.26, z: 0.26 }, { x: 0.26, z: 0.26 },
  { x: 0, z: -0.42 }, { x: -0.42, z: 0 }, { x: 0.42, z: 0 }, { x: 0, z: 0.42 },
];

export function fanOffset(nth: number, of: number): Vec2 {
  if (of <= 1) return { x: 0, z: 0 };
  return FAN[((nth % FAN.length) + FAN.length) % FAN.length]!;
}

/**
 * Jail is split like the printed face: the barred cell in the corner nearest
 * the middle of the board, "just visiting" along the two outer strips. Offsets
 * are measured toward the middle on each axis, so any corner works.
 */
const JAIL_IN: readonly Vec2[] = [
  { x: 0.3, z: 0.3 }, { x: 0.75, z: 0.75 }, { x: 0.75, z: 0.25 }, { x: 0.25, z: 0.75 },
];
const JAIL_VISIT: readonly Vec2[] = [
  { x: -0.72, z: -0.72 }, { x: -0.72, z: 0.1 }, { x: 0.1, z: -0.72 }, { x: -0.72, z: 0.8 },
  { x: 0.8, z: -0.72 }, { x: -0.72, z: 0.45 }, { x: 0.45, z: -0.72 },
];

export function jailSpot(i: number, nth: number, jailed: boolean): Vec2 {
  const t = tileTransform(i);
  const list = jailed ? JAIL_IN : JAIL_VISIT;
  const o = list[nth % list.length]!;
  return { x: t.x - Math.sign(t.x) * o.x, z: t.z - Math.sign(t.z) * o.z };
}

/** A parabolic jump from one place to another, `t` running 0 to 1. */
export function hopArc(from: Vec2, to: Vec2, t: number, height = 0.55) {
  const k = Math.max(0, Math.min(1, t));
  return {
    x: from.x + (to.x - from.x) * k,
    y: height * 4 * k * (1 - k),
    z: from.z + (to.z - from.z) * k,
  };
}

/**
 * A die's faces, in three.js BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z.
 * Opposite faces sum to seven, as on a real die.
 */
const DIE_FACES: Record<number, [number, number, number]> = {
  1: [1, 0, 0], 6: [-1, 0, 0],
  2: [0, 1, 0], 5: [0, -1, 0],
  3: [0, 0, 1], 4: [0, 0, -1],
};

export function faceNormal(value: number): [number, number, number] {
  return DIE_FACES[value] ?? DIE_FACES[1]!;
}

/**
 * The orientation that brings a value's face up, as XYZ Euler angles. The dice
 * are animated onto this rather than simulated into it, so a die can never come
 * to rest showing something the server did not roll — the same guarantee the
 * flat board's CSS cube gives, for the same reason.
 */
export function diceEuler(value: number): [number, number, number] {
  switch (value) {
    case 1: return [0, 0, Math.PI / 2];
    case 6: return [0, 0, -Math.PI / 2];
    case 2: return [0, 0, 0];
    case 5: return [Math.PI, 0, 0];
    case 3: return [-Math.PI / 2, 0, 0];
    case 4: return [Math.PI / 2, 0, 0];
    default: return [0, 0, 0];
  }
}

/** Where something of a given height rests on the board without sinking into it. */
export function restY(size: number): number {
  return BOARD_TOP + size / 2;
}

/** The viewing envelope: never edge-on, never under the table, never inside it. */
export const POLAR_MIN = 0.35;   // ~20 degrees off vertical
export const POLAR_MAX = 1.36;   // ~78 degrees, just above the horizon
export const DIST_MIN = 14;
export const DIST_MAX = 36;

export function clampCamera(polar: number, distance: number) {
  return {
    polar: Math.min(POLAR_MAX, Math.max(POLAR_MIN, polar)),
    distance: Math.min(DIST_MAX, Math.max(DIST_MIN, distance)),
  };
}

/**
 * Which way round to start the table so the viewer's own seat is nearest them.
 * Four sides, so seats past the fourth share an edge with an earlier one —
 * which is what happens at a real table too.
 */
export function homeAzimuth(seat: number | null, seats: number): number {
  if (seat === null || seats <= 1) return 0;
  return (seat % 4) * (Math.PI / 2);
}

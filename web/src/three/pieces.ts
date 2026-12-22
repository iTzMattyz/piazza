import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

/**
 * A playing piece per game token: a chunky silhouette, extruded and bevelled so
 * every edge catches the key light, standing upright on the board the way a cast
 * metal piece does.
 *
 * Silhouettes rather than modelled objects, for the same reason the flat board
 * uses one glyph per piece: a preset can name any token it likes, and an unknown
 * name has to produce something rather than throw. Unknown names get a turned
 * pawn, which is what `pieceGlyph`'s generic marker is in three dimensions.
 *
 * One rule these paths must keep: no subpath may *start* inside another one.
 * `SVGLoader.createShapes` decides what is a hole by testing a subpath's first
 * point against the others, so a sail whose first point lands inside the mast
 * becomes a hole punched through it rather than a second piece of the shape.
 */

/** Drawn in a 100x100 box with SVG's y-down axis, so the piece stands on y=100. */
const PATHS: Record<string, string> = {
  // Top hat: crown over a brim.
  'top hat': 'M30 8 h40 v62 h16 a4 4 0 0 1 0 22 h-72 a4 4 0 0 1 0-22 h16 z',

  // Roadster: body in one stroke, then the two wheels, which start below it.
  car: 'M8 62 l6-16 h18 l10-16 h22 l8 16 h18 l6 16 v16 h-84 z'
     + ' M17 92 a9 9 0 1 0 18 0 a9 9 0 1 0-18 0 z'
     + ' M67 92 a9 9 0 1 0 18 0 a9 9 0 1 0-18 0 z',

  // Scottie dog in profile: ear, head, muzzle, body, legs, tail.
  dog: 'M14 32 l6-18 l10 12 h14 a15 15 0 0 1 15 15 v5 h15 a12 12 0 0 1 12 12 v14'
     + ' l6-12 l4 4 l-8 18 h-6 v-8 h-6 v25 h-12 v-22 h-22 v22 h-12 v-27'
     + ' a20 20 0 0 1-10-17 z',

  // Cat: ears, head, curled body, upright tail.
  cat: 'M18 36 l4-22 l13 13 h14 l13-13 l4 22 a16 16 0 0 1-8 15 v9 h18'
     + ' a14 14 0 0 1 14 14 v19 h-11 v-17 a6 6 0 0 0-6-6 h-49'
     + ' a13 13 0 0 1-13-13 v-6 a16 16 0 0 1 7-15 z',

  // Boot: shaft, foot, sole.
  boot: 'M32 6 h26 v52 h10 a22 22 0 0 1 22 22 v12 h-70 a8 8 0 0 1-8-8 v-16 a18 18 0 0 1 12-18 z',

  // Ship: hull, mast, two sails. Each sail starts clear of the mast.
  ship: 'M6 68 h88 l-12 26 h-64 z'
      + ' M46 6 h8 v56 h-8 z'
      + ' M84 46 h-30 l30-32 z'
      + ' M18 48 h26 v-26 z',

  // Flat iron from the side: handle, then the body beneath it.
  iron: 'M26 14 h30 a16 16 0 0 1 16 16 h-12 a6 6 0 0 0-6-6 h-22 a6 6 0 0 0-6 6 h-12 a16 16 0 0 1 16-16 z'
      + ' M14 44 h72 l10 30 a6 6 0 0 1-6 8 h-80 a6 6 0 0 1-6-8 z',

  // Thimble: tapered cup with a rolled rim.
  thimble: 'M34 8 a22 22 0 0 1 32 0 l10 68 a8 8 0 0 1-8 10 h-36 a8 8 0 0 1-8-10 z',

  // Wheelbarrow: tray, handle, leg, wheel — each starting outside the last.
  wheelbarrow: 'M10 30 h56 l14 34 h-56 z'
             + ' M94 18 v11 l-26 9 v-11 z'
             + ' M26 82 h10 v-18 h-10 z'
             + ' M18 84 a12 12 0 1 0 24 0 a12 12 0 1 0-24 0 z',

  // Duck: head, bill, body, tail.
  duck: 'M42 6 a17 17 0 0 1 17 17 v5 l25 7 l-25 7 a45 45 0 0 1 17 33'
      + ' a20 20 0 0 1-20 17 h-32 a23 23 0 0 1-23-23 a31 31 0 0 1 24-29'
      + ' a17 17 0 0 1 17-34 z',

  // Penguin: body in one stroke, then a flipper each side.
  penguin: 'M50 6 a20 20 0 0 1 20 20 a34 34 0 0 1 14 30 v20 a12 12 0 0 1-12 12'
         + ' h-44 a12 12 0 0 1-12-12 v-20 a34 34 0 0 1 14-30 a20 20 0 0 1 20-20 z'
         + ' M6 58 l12-6 v36 z'
         + ' M94 58 l-12-6 v36 z',

  // Horse in profile: ear, head, neck, body, legs, tail.
  horse: 'M20 10 l16 8 h14 a18 18 0 0 1 18 18 v10 h12 a14 14 0 0 1 14 14 v14'
       + ' l6 6 l-4 6 l-12-12 v24 h-12 v-22 h-30 v22 h-12 v-25'
       + ' a22 22 0 0 1-14-20 v-25 z',
};

/** The Italian preset names the same eight pieces, so they share the silhouettes. */
const ALIASES: Record<string, string> = {
  hat: 'top hat',
  cilindro: 'top hat',
  automobile: 'car',
  cane: 'dog',
  scarpa: 'boot',
  nave: 'ship',
  'ferro da stiro': 'iron',
  ditale: 'thimble',
  carriola: 'wheelbarrow',
  barrow: 'wheelbarrow',
};

/** How tall a piece stands on the board, in world units. */
const TOKEN_HEIGHT = 0.78;

const cache = new Map<string, THREE.BufferGeometry>();

/** A turned pawn, for a preset that names a piece we have no silhouette for. */
function pawn(): THREE.BufferGeometry {
  const profile = [
    [0, 0], [0.30, 0], [0.32, 0.05], [0.23, 0.11], [0.17, 0.22],
    [0.14, 0.36], [0.21, 0.42], [0.22, 0.47], [0.14, 0.52],
    [0.16, 0.58], [0.21, 0.64], [0.19, 0.72], [0.10, 0.78], [0, 0.80],
  ].map(([x, y]) => new THREE.Vector2(x! * (TOKEN_HEIGHT / 0.8), y! * (TOKEN_HEIGHT / 0.8)));
  const g = new THREE.LatheGeometry(profile, 32);
  g.computeVertexNormals();
  return g;
}

function fromPath(d: string): THREE.BufferGeometry {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d}"/></svg>`;
  const parsed = new SVGLoader().parse(svg);
  const shapes = parsed.paths.flatMap(p => SVGLoader.createShapes(p));
  if (shapes.length === 0) return pawn();

  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: 14,
    bevelEnabled: true,
    bevelSize: 1.7,
    bevelThickness: 1.7,
    bevelSegments: 2,
    curveSegments: 10,
  });

  // SVG's y runs down, so the silhouette arrives upside down. A half turn about
  // X rights it without mirroring — scaling by -1 would invert every face and
  // light the piece from the inside.
  geo.rotateX(Math.PI);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const height = box.max.y - box.min.y;
  geo.translate(
    -(box.min.x + box.max.x) / 2,
    -box.min.y,
    -(box.min.z + box.max.z) / 2,
  );
  const s = TOKEN_HEIGHT / (height || 1);
  geo.scale(s, s, s);
  geo.computeVertexNormals();
  return geo;
}

export function tokenGeometry(name: string): THREE.BufferGeometry {
  const raw = name.trim().toLowerCase();
  const key = ALIASES[raw] ?? raw;
  let geo = cache.get(key);
  if (!geo) {
    const d = PATHS[key];
    // A bad path must not take the board down with it: fall back to the pawn.
    try {
      geo = d ? fromPath(d) : pawn();
    } catch {
      geo = pawn();
    }
    cache.set(key, geo);
  }
  return geo;
}

export function disposeTokens(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

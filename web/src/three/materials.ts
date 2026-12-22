import * as THREE from 'three';

/**
 * Every surface in the scene, drawn in code. Nothing here is fetched: the wood
 * and the baize are painted onto an offscreen canvas and uploaded, which keeps
 * the server one process serving one bundle and keeps a slow connection from
 * showing an untextured board.
 *
 * The module owns what it creates and `disposeMaterials` gives all of it back,
 * so switching to the flat board and back does not leak a GPU buffer per visit.
 */

const owned: { dispose(): void }[] = [];
function own<T extends { dispose(): void }>(v: T): T {
  owned.push(v);
  return v;
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  return [c, ctx];
}

/** A dark, matte table. Grain arcs rather than noise, so it reads as timber. */
export function woodTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512);
  g.fillStyle = '#2a1c12';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 220; i++) {
    const y = Math.random() * 512;
    const light = 0.02 + Math.random() * 0.05;
    g.strokeStyle = `rgba(190,140,90,${light})`;
    g.lineWidth = 0.5 + Math.random() * 2.4;
    g.beginPath();
    g.moveTo(-20, y);
    // One shallow arc across the whole width: straight lines look like a grid.
    g.bezierCurveTo(140, y + (Math.random() - 0.5) * 26, 380, y + (Math.random() - 0.5) * 26, 532, y);
    g.stroke();
  }
  // A few knots, so the repeat is not obviously a repeat.
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const r = 6 + Math.random() * 16;
    const knot = g.createRadialGradient(x, y, 1, x, y, r);
    knot.addColorStop(0, 'rgba(20,12,7,0.55)');
    knot.addColorStop(1, 'rgba(20,12,7,0)');
    g.fillStyle = knot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = own(new THREE.CanvasTexture(c));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Fine baize noise for the lip the board sits on. */
export function feltTexture(color = '#1e4437'): THREE.CanvasTexture {
  const [c, g] = canvas(256);
  // The preset's board colour is chosen to be printed on, so it is far too pale
  // to be the cloth underneath one. Take its hue and put it in the shade.
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(0,0,0,0.62)';
  g.fillRect(0, 0, 256, 256);
  const img = g.getImageData(0, 0, 256, 256);
  const px = img.data;
  for (let i = 0; i < px.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    px[i] = Math.max(0, Math.min(255, px[i]! + n));
    px[i + 1] = Math.max(0, Math.min(255, px[i + 1]! + n));
    px[i + 2] = Math.max(0, Math.min(255, px[i + 2]! + n));
  }
  g.putImageData(img, 0, 0);

  const tex = own(new THREE.CanvasTexture(c));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The six faces of a die, pips drawn in the same arrangement as the flat board. */
export function pipTextures(): THREE.CanvasTexture[] {
  // Board-order faces: +X, -X, +Y, -Y, +Z, -Z — matching layout.ts's DIE_FACES.
  const values = [1, 6, 2, 5, 3, 4];
  const spots: Record<number, [number, number][]> = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
  };
  return values.map(v => {
    const [c, g] = canvas(128);
    g.fillStyle = '#f6f2e8';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#1a1a1a';
    for (const [cx, cy] of spots[v]!) {
      g.beginPath();
      g.arc(26 + cx * 38, 26 + cy * 38, 11, 0, Math.PI * 2);
      g.fill();
    }
    const tex = own(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

export type SceneMaterials = {
  table: THREE.MeshStandardMaterial;
  boardEdge: THREE.MeshStandardMaterial;
  boardFelt: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  house: THREE.MeshStandardMaterial;
  houseRoof: THREE.MeshStandardMaterial;
  hotel: THREE.MeshStandardMaterial;
  hotelRoof: THREE.MeshStandardMaterial;
  die: THREE.MeshStandardMaterial[];
};

export function makeMaterials(feltColor?: string): SceneMaterials {
  const std = (p: THREE.MeshStandardMaterialParameters) =>
    own(new THREE.MeshStandardMaterial(p));
  return {
    table: std({ map: woodTexture(), roughness: 0.78, metalness: 0.05 }),
    boardEdge: std({ color: 0x141310, roughness: 0.72 }),
    boardFelt: std({ map: feltTexture(feltColor), roughness: 0.96 }),
    brass: std({ color: 0xb98b2e, metalness: 0.85, roughness: 0.32 }),
    house: std({ color: 0x1f7a3f, roughness: 0.5 }),
    houseRoof: std({ color: 0x14562c, roughness: 0.5 }),
    hotel: std({ color: 0xb3262b, roughness: 0.5 }),
    hotelRoof: std({ color: 0x7d181c, roughness: 0.5 }),
    die: pipTextures().map(map => std({ map, roughness: 0.42, metalness: 0.02 })),
  };
}

/**
 * A player's metal, one material per colour however many tokens wear it. Cached
 * because eight players redrawing every frame would otherwise be eight new
 * materials a frame, each one a shader compile.
 */
const metals = new Map<string, THREE.MeshStandardMaterial>();

export function seatMetal(hex: string): THREE.MeshStandardMaterial {
  let m = metals.get(hex);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      metalness: 0.72,
      roughness: 0.28,
    });
    metals.set(hex, m);
  }
  return m;
}

export function disposeMaterials(): void {
  for (const o of owned.splice(0)) o.dispose();
  for (const m of metals.values()) m.dispose();
  metals.clear();
}

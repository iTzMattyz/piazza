import * as THREE from 'three';
import type { GameConfig } from '../../../src/config/load.ts';

/**
 * All forty printed faces on one texture.
 *
 * A material per tile would be forty draw calls for a board that never changes;
 * one atlas lets the whole printed surface be a single merged mesh. Only the
 * things that genuinely change — who owns what, what is mortgaged — are drawn
 * separately, as decals above the face.
 *
 * The faces are drawn in the same visual language as the flat `Tile`, so the
 * two views look like the same game rather than two games.
 */

/** 8 columns x 5 rows of 256x409 cells, which is an edge tile's aspect. */
const COLS = 8;
const ROWS = 5;
const SIZE = 2048;
const CW = SIZE / COLS;            // 256
const CH = Math.floor(SIZE / ROWS); // 409

export type Atlas = {
  texture: THREE.CanvasTexture;
  /** The cell for a space, in UV space, y already flipped for three. */
  uv(i: number): { u: number; v: number; w: number; h: number };
};

/** The glyph a space with no price shows, matching the flat board's table. */
const GLYPH: Record<string, string> = {
  go: '⬅', jail: '🔒', gotojail: '🚔', freeparking: '🅿',
  chance: '?', chest: '🎁', tax: '💰',
};

/** Wrap to at most `max` lines, shrinking the face until the longest line fits. */
function fitLines(
  g: CanvasRenderingContext2D, text: string, width: number, max: number,
  start: number, family: string,
): { lines: string[]; size: number } {
  for (let size = start; size >= 9; size -= 1) {
    g.font = `700 ${size}px ${family}`;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (g.measureText(next).width <= width || !line) line = next;
      else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    if (lines.length <= max && lines.every(l => g.measureText(l).width <= width)) {
      return { lines, size };
    }
  }
  // Nothing fits: one very small line, clipped by the caller's cell.
  g.font = `700 9px ${family}`;
  return { lines: [text], size: 9 };
}

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';

export function buildAtlas(
  config: GameConfig,
  translate: (s: string) => string,
): Atlas {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2d context');

  g.fillStyle = '#f3efe2';
  g.fillRect(0, 0, SIZE, SIZE);

  const cur = config.rules.currency;
  const colors = config.rules.theme_colors as Record<string, string>;

  config.board.forEach((def, i) => {
    const cx = (i % COLS) * CW;
    const cy = Math.floor(i / COLS) * CH;
    const corner = i % 10 === 0;
    // A corner's face is square; drawn centred in its cell so it is not stretched.
    const w = corner ? CW : CW;
    const h = corner ? CW : CH;
    const ox = cx;
    const oy = cy + (corner ? (CH - CW) / 2 : 0);

    g.save();
    g.beginPath();
    g.rect(ox, oy, w, h);
    g.clip();

    g.fillStyle = '#f3efe2';
    g.fillRect(ox, oy, w, h);

    // The colour band along the outer edge, exactly as the printed board has it.
    const band = def.type === 'property' ? colors[def.group] : undefined;
    const bandH = band ? h * 0.22 : 0;
    if (band) {
      g.fillStyle = band;
      g.fillRect(ox, oy, w, bandH);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(ox, oy + bandH - 2, w, 2);
    }

    g.strokeStyle = 'rgba(0,0,0,0.34)';
    g.lineWidth = 3;
    g.strokeRect(ox + 1.5, oy + 1.5, w - 3, h - 3);

    const pad = w * 0.08;
    const inner = w - pad * 2;
    const buyable = 'price' in def;
    const name = translate(def.name).toUpperCase();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#171410';

    // Jail prints its cell in the face's top-left, which the board turns toward
    // the middle for every corner; "just visiting" runs along the outer strip.
    if (def.type === 'jail') {
      const cw = w * 0.64;
      g.fillStyle = '#f28c28';
      g.fillRect(ox, oy, cw, cw);
      g.fillStyle = 'rgba(23,20,16,0.55)';
      for (let k = 1; k < 5; k++) g.fillRect(ox + (k * cw) / 5 - 3, oy, 6, cw);
      g.strokeStyle = '#171410';
      g.lineWidth = 6;
      g.strokeRect(ox - 3, oy - 3, cw + 3, cw + 3);

      g.font = `${Math.round(cw * 0.26)}px system-ui, "Segoe UI Symbol", sans-serif`;
      g.fillText(GLYPH.jail!, ox + cw / 2, oy + cw * 0.34);
      const tag = fitLines(g, name, cw * 0.8, 1, Math.round(cw * 0.16), SERIF);
      g.fillStyle = '#f3efe2';
      g.fillRect(ox + cw * 0.08, oy + cw * 0.62, cw * 0.84, tag.size * 1.4);
      g.fillStyle = '#171410';
      g.font = `700 ${tag.size}px ${SERIF}`;
      g.fillText(tag.lines[0]!, ox + cw / 2, oy + cw * 0.62 + tag.size * 0.72);

      const visit = fitLines(g, translate('Just visiting').toUpperCase(), w * 0.9, 1, Math.round(w * 0.1), SERIF);
      g.font = `700 ${visit.size}px ${SERIF}`;
      g.fillText(visit.lines[0]!, ox + w / 2, oy + cw + (h - cw) / 2);
      g.restore();
      return;
    }

    let y = oy + bandH + (h - bandH) * (corner ? 0.34 : 0.3);

    const glyph = !buyable ? GLYPH[def.type] : undefined;
    if (glyph) {
      g.font = `${Math.round(h * 0.17)}px system-ui, "Segoe UI Symbol", sans-serif`;
      g.fillText(glyph, ox + w / 2, y);
      y += h * 0.17;
    }

    const { lines, size } = fitLines(g, name, inner, corner ? 2 : 3, Math.round(w * 0.15), SERIF);
    g.font = `700 ${size}px ${SERIF}`;
    g.fillStyle = '#171410';
    lines.forEach((l, n) => g.fillText(l, ox + w / 2, y + n * size * 1.08));

    const foot = oy + h - h * 0.09;
    g.font = `600 ${Math.round(w * 0.12)}px ${SERIF}`;
    if (buyable) {
      g.fillText(`${cur}${def.price}`, ox + w / 2, foot);
    } else if (def.type === 'tax') {
      const amount = def.percent !== undefined ? `${def.percent}%` : `${cur}${def.amount}`;
      g.fillText(amount, ox + w / 2, foot);
    }

    g.restore();
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return {
    texture,
    uv(i: number) {
      const corner = i % 10 === 0;
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const w = CW / SIZE;
      const h = (corner ? CW : CH) / SIZE;
      const u = (col * CW) / SIZE;
      // Canvas y runs down, UV runs up.
      const top = (row * CH + (corner ? (CH - CW) / 2 : 0)) / SIZE;
      return { u, v: 1 - top - h, w, h };
    },
  };
}

export function disposeAtlas(a: Atlas): void {
  a.texture.dispose();
}

/** The board's own middle: the title, printed across the field. */
export function centreTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2d context');

  g.fillStyle = '#e9e3d2';
  g.fillRect(0, 0, 1024, 1024);
  // A faint printed tint so the field is not a flat sheet under a hard light.
  const wash = g.createRadialGradient(512, 512, 60, 512, 512, 640);
  wash.addColorStop(0, 'rgba(255,255,255,0.5)');
  wash.addColorStop(1, 'rgba(120,110,92,0.18)');
  g.fillStyle = wash;
  g.fillRect(0, 0, 1024, 1024);

  g.save();
  g.translate(512, 512);
  g.rotate(-Math.PI / 4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  let size = 150;
  do {
    g.font = `700 ${size}px ${SERIF}`;
    size -= 4;
  } while (g.measureText(title).width > 840 && size > 30);

  g.fillStyle = '#b3262b';
  g.fillText(title.toUpperCase(), 0, 0);
  g.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

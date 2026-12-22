/**
 * A glyph per game piece. Presets name their own pieces, so this maps by name
 * and falls back to a generic marker for a custom board's pieces.
 */
const GLYPHS: Record<string, string> = {
  dog: '🐕',
  'top hat': '🎩',
  hat: '🎩',
  car: '🚗',
  boot: '👢',
  ship: '⛵',
  iron: '🧼',
  thimble: '🪡',
  wheelbarrow: '🛒',
  barrow: '🛒',
  cat: '🐈',
  duck: '🦆',
  penguin: '🐧',
  horse: '🐎',
  // The Italian board names the same eight pieces.
  cane: '🐕',
  cilindro: '🎩',
  automobile: '🚗',
  scarpa: '👢',
  nave: '⛵',
  'ferro da stiro': '🧼',
  ditale: '🪡',
  carriola: '🛒',
};

export function pieceGlyph(name: string): string {
  return GLYPHS[name.trim().toLowerCase()] ?? '⬤';
}

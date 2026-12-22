/**
 * Mulberry32. The engine's only source of randomness, threaded through
 * GameState so a game replays identically from its seed. No Math.random.
 */
function step(rng: number): [number, number] {
  const t = (rng + 0x6d2b79f5) | 0;
  let x = t;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return [t, ((x ^ (x >>> 14)) >>> 0) / 4294967296];
}

export function nextInt(rng: number, max: number): [number, number] {
  const [next, f] = step(rng);
  return [next, Math.floor(f * max)];
}

export function rollDie(rng: number): [number, number] {
  const [next, v] = nextInt(rng, 6);
  return [next, v + 1];
}

export function shuffle<T>(rng: number, items: readonly T[]): [number, T[]] {
  const out = [...items];
  let r = rng;
  for (let i = out.length - 1; i > 0; i--) {
    const [next, j] = nextInt(r, i + 1);
    r = next;
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return [r, out];
}

/** The geometry of a six-sided die, in one table so nothing can drift apart. */

/** Which of a face's nine cells carry a pip, in reading order. */
export const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

/**
 * The rotation that swings a face off the front of the cube and into its own
 * place on it, as [axis, degrees]. Opposite faces sum to seven: 1/6 front and
 * back, 3/4 right and left, 2/5 top and bottom.
 */
export const PLACE: Record<number, ['x' | 'y', number]> = {
  1: ['y', 0], 6: ['y', 180], 3: ['y', 90], 4: ['y', -90], 2: ['x', 90], 5: ['x', -90],
};

/**
 * The inverse: [x, y] degrees that bring a face back to the front. Always a
 * plain x/y pair, because CSS only interpolates a transform per-function while
 * the two lists have the same shape. Mixing shapes drops it to matrix
 * interpolation, which decomposes to the shortest path and silently discards
 * every extra revolution the tumble was meant to spin through.
 */
export function showFace(n: number): [number, number] {
  const [axis, deg] = PLACE[n] ?? PLACE[1]!;
  return axis === 'x' ? [-deg, 0] : [0, -deg];
}

/** Where a face sits on the cube, as a CSS transform. */
export function placeFace(n: number): string {
  const [axis, deg] = PLACE[n] ?? PLACE[1]!;
  return `rotate${axis.toUpperCase()}(${deg}deg) translateZ(calc(var(--sz) / 2))`;
}

/**
 * A private joke, kept in one place so it is obvious and easy to delete.
 * A player whose name carries any of these gets their dice drawn by somebody
 * who has clearly never seen a die. Nobody else's board changes, and the
 * number shown is still the number the server rolled — it is a bad drawing,
 * not a lie.
 */
const TROLLED = /gino|paoli|paolo/i;

export function drawsBadDice(name: string | undefined | null): boolean {
  return TROLLED.test(name ?? '');
}

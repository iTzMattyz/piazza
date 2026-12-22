import { loadPreset } from '../src/config/load.js';
import { createInitialState, type GameState } from '../src/engine/state.js';
import { reduce } from '../src/engine/reduce.js';
import type { Action } from '../src/engine/actions.js';

export const cfg = loadPreset('configs/siena', 'siena');

export function newGame(names = ['Alice', 'Bob'], seed = 1): GameState {
  return createInitialState(cfg, names.map((n, i) => ({ name: n, token: `T${i}` })), seed);
}

/** Queue dice for the next rolls. Test-only path; see GameState.forcedDice. */
export function withDice(s: GameState, dice: [number, number][]): GameState {
  return { ...s, forcedDice: [...s.forcedDice, ...dice] };
}

/** Apply actions in order, throwing on the first error event so tests fail loudly. */
export function apply(s: GameState, ...actions: Action[]): GameState {
  let cur = s;
  for (const a of actions) {
    const out = reduce(cur, a, cfg);
    const err = out.events.find(e => e.error);
    if (err) throw new Error(`action ${a.type} rejected: ${err.line?.key}`);
    cur = out.state;
  }
  return cur;
}

/** Apply one action and return its result without throwing. */
export function step(s: GameState, action: Action) {
  return reduce(s, action, cfg);
}

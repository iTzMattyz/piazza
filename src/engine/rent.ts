import type { GameConfig } from '../config/load.js';
import type { GameState } from './state.js';
import { countOwnedOfType, groupComplete } from './helpers.js';

/**
 * Rent owed to the space's owner, already including the full-set bonus, rail
 * count, utility dice multiplier and state.rentMultiplier. Does not know who
 * is landing — the caller must skip charging when the lander owns the space.
 */
export function rentFor(
  state: GameState, config: GameConfig, space: number, roll: [number, number],
): number {
  const prop = state.properties[space];
  const def = config.board[space];
  if (!prop || !def || prop.owner === null || prop.mortgaged) return 0;
  const owner = prop.owner;

  let base = 0;
  if (def.type === 'property') {
    base = def.rent[prop.houses] ?? def.rent[0];
    if (prop.houses === 0 && config.rules.double_rent_full_set
        && groupComplete(state, config, def.group, owner)) {
      base *= 2;
    }
  } else if (def.type === 'rail') {
    const owned = countOwnedOfType(state, config, owner, 'rail');
    base = def.rent[Math.min(owned, def.rent.length) - 1] ?? 0;
  } else if (def.type === 'utility') {
    const owned = countOwnedOfType(state, config, owner, 'utility');
    const mult = def.dice_multiplier[Math.min(owned, def.dice_multiplier.length) - 1] ?? 0;
    base = (roll[0] + roll[1]) * mult;
  }

  return Math.round(base * state.rentMultiplier);
}

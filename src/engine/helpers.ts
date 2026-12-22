import type { GameConfig } from '../config/load.js';
import type { Space } from '../config/schema.js';
import { isBuyable } from '../config/schema.js';
import type { GameEvent, GameState, PlayerId } from './state.js';

/** Board index of the single space of a given type. Guaranteed by config validation. */
export function indexOfType(config: GameConfig, type: Space['type']): number {
  return config.board.findIndex(s => s.type === type);
}

export function ownedSpaces(state: GameState, player: PlayerId): number[] {
  return Object.entries(state.properties)
    .filter(([, p]) => p.owner === player)
    .map(([i]) => Number(i));
}

export function countOwnedOfType(
  state: GameState, config: GameConfig, player: PlayerId, type: Space['type'],
): number {
  return ownedSpaces(state, player).filter(i => config.board[i]!.type === type).length;
}

/** Every board index belonging to a colour group. */
export function groupSpaces(config: GameConfig, group: string): number[] {
  return config.board.flatMap((s, i) => (s.type === 'property' && s.group === group ? [i] : []));
}

export function groupComplete(
  state: GameState, config: GameConfig, group: string, player: PlayerId,
): boolean {
  const spaces = groupSpaces(config, group);
  return spaces.length > 0 && spaces.every(i => state.properties[i]!.owner === player);
}

/**
 * Move cash. `to === null` means the bank; a fee paid to the bank feeds the
 * Free Parking pot when that rule is on and the caller passes toPot.
 */
export function transfer(
  state: GameState, config: GameConfig,
  from: PlayerId | null, to: PlayerId | null, amount: number, toPot = false,
  ev?: GameEvent[],
): void {
  if (from !== null) {
    state.players[from]!.cash -= amount;
    ev?.push({ fx: { kind: 'cash', player: from, delta: -amount } });
  }
  if (to !== null) {
    state.players[to]!.cash += amount;
    ev?.push({ fx: { kind: 'cash', player: to, delta: amount } });
  } else if (toPot && config.rules.free_parking_pot) state.pot += amount;
}

/** Cash plus everything the player could raise by selling buildings and mortgaging. */
export function liquidValue(state: GameState, config: GameConfig, player: PlayerId): number {
  let total = state.players[player]!.cash;
  for (const i of ownedSpaces(state, player)) {
    const space = config.board[i]!;
    const prop = state.properties[i]!;
    if (space.type === 'property' && prop.houses > 0) {
      total += Math.round(space.house_cost / 2) * prop.houses;
    }
    if (!prop.mortgaged && isBuyable(space)) total += config.mortgageOf[i]!;
  }
  return total;
}

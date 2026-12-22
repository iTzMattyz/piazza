import type { GameConfig } from '../config/load.js';
import { line, type GameState, type Line, type PlayerId } from './state.js';
import { groupComplete, groupSpaces } from './helpers.js';

/** Null when the build is legal, otherwise the reason it is not. */
export function canBuild(
  state: GameState, config: GameConfig, player: PlayerId, space: number,
): Line | null {
  const def = config.board[space];
  const prop = state.properties[space];
  if (!def || !prop || def.type !== 'property') return line('You can only build on colour properties.');
  if (prop.owner !== player) return line('You do not own that property.');
  if (!config.rules.build_without_full_set && !groupComplete(state, config, def.group, player)) {
    return line('You need the whole colour group first.');
  }

  const siblings = groupSpaces(config, def.group);
  if (siblings.some(i => state.properties[i]!.mortgaged)) {
    return line('You cannot build while a property in the group is mortgaged.');
  }
  if (prop.houses >= 5) return line('That property already has a hotel.');

  if (config.rules.even_build_rule) {
    const min = Math.min(...siblings.map(i => state.properties[i]!.houses));
    if (prop.houses > min) {
      return line('Even build rule: build on the least developed property in the group first.');
    }
  }

  if (prop.houses === 4) {
    if (state.hotels < 1) return line('No hotels left in the supply.');
  } else if (state.houses < 1) {
    return line('No houses left in the supply.');
  }

  if (state.players[player]!.cash < def.house_cost) return line('You cannot afford that house.');
  return null;
}

/** Null when selling is legal, otherwise the reason it is not. */
export function canSell(
  state: GameState, config: GameConfig, player: PlayerId, space: number,
): Line | null {
  const def = config.board[space];
  const prop = state.properties[space];
  if (!def || !prop || def.type !== 'property') return line('Nothing to sell there.');
  if (prop.owner !== player) return line('You do not own that property.');
  if (prop.houses === 0) return line('There are no buildings there.');

  if (config.rules.even_build_rule) {
    const siblings = groupSpaces(config, def.group);
    const max = Math.max(...siblings.map(i => state.properties[i]!.houses));
    if (prop.houses < max) {
      return line('Even build rule: sell from the most developed property in the group first.');
    }
  }

  // Breaking a hotel needs four houses available to put back on the board.
  if (prop.houses === 5 && state.houses < 4) {
    return line('Not enough houses in the supply to break the hotel.');
  }
  return null;
}

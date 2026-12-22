import type { GameConfig } from '../config/load.js';
import { line, type GameEvent, type GameState, type PlayerId } from './state.js';
import { charge } from './landing.js';

/**
 * Resolve a roll made from inside jail.
 * Returns true when the player is out and should move by the dice total.
 */
export function rollInJail(
  s: GameState, config: GameConfig, id: PlayerId, dice: [number, number], ev: GameEvent[],
): boolean {
  const p = s.players[id]!;

  if (dice[0] === dice[1]) {
    p.inJail = false;
    p.jailTurns = 0;
    ev.push({ line: line('{name} rolls doubles and leaves jail.', { name: p.name }) });
    return true;
  }

  p.jailTurns += 1;
  if (p.jailTurns >= config.rules.jail_max_turns) {
    p.inJail = false;
    p.jailTurns = 0;
    charge(s, config, id, null, config.rules.jail_fine, ev);
    ev.push({ line: line('{name} pays the fine after {n} turns and leaves jail.', {
      name: p.name, n: config.rules.jail_max_turns,
    }) });
    return true;
  }

  ev.push({ line: line('{name} stays in jail.', { name: p.name }) });
  return false;
}

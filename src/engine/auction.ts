import type { GameConfig } from '../config/load.js';
import { line, type GameEvent, type GameState, type PlayerId } from './state.js';
import { settlePhase } from './landing.js';

function activeBidders(s: GameState, out: PlayerId[]): PlayerId[] {
  return s.players.filter(p => !p.bankrupt && !out.includes(p.id)).map(p => p.id);
}

/** Open bidding on a space. Everyone bids at once; there is no bid order. */
export function openAuction(s: GameState, config: GameConfig, space: number, ev: GameEvent[]): void {
  if (s.players.filter(p => !p.bankrupt).length < 2) { settlePhase(s); return; }
  s.phase = { kind: 'auction', space, high: 0, highBidder: null, out: [] };
  ev.push({ line: line('{space} goes to auction.', { space: config.board[space]!.name }) });
}

/**
 * Close the auction once nobody left can raise the bid — that includes the
 * instant win where the leader has simply outspent everyone else's cash, so a
 * table never sits waiting on players who could not legally bid anyway.
 * `force` closes it regardless, which is what an expired clock does.
 */
export function settleAuction(
  s: GameState, config: GameConfig, ev: GameEvent[], force = false,
): void {
  if (s.phase.kind !== 'auction') return;
  const { space, high, highBidder, out } = s.phase;

  const contenders = activeBidders(s, out)
    .filter(id => id !== highBidder && s.players[id]!.cash > high);
  if (!force && contenders.length > 0) return;

  if (highBidder !== null && high > 0) {
    s.players[highBidder]!.cash -= high;
    s.properties[space]!.owner = highBidder;
    ev.push({ line: line('{name} wins {space} for {c}{n}.', {
      name: s.players[highBidder]!.name, space: config.board[space]!.name,
      c: config.rules.currency, n: high,
    }) });
  } else {
    ev.push({ line: line('Nobody bids on {space}.', { space: config.board[space]!.name }) });
  }
  settlePhase(s);
}

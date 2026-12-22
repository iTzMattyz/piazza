import type { GameConfig } from '../config/load.js';
import type { Action } from './actions.js';
import { canBuild, canSell } from './build.js';
import { groupComplete, groupSpaces, ownedSpaces } from './helpers.js';
import type { GameState, PlayerId, Trade, TradeSide } from './state.js';

/** Cash a bot keeps back for the next rent. */
const RESERVE = 150;

function valueOf(config: GameConfig, s: GameState, side: TradeSide): number {
  return side.cash + side.jailCards * config.rules.jail_fine + side.spaces.reduce((sum, i) => {
    const space = config.board[i]!;
    const price = 'price' in space ? space.price : 0;
    return sum + (s.properties[i]!.mortgaged ? price / 2 : price);
  }, 0);
}

/** Yes to a clear gain, never to one that hands the other player a whole colour group. */
function wantsTrade(s: GameState, config: GameConfig, trade: Trade): boolean {
  if (valueOf(config, s, trade.give) < valueOf(config, s, trade.want) * 1.2) return false;
  return !trade.want.spaces.some(i => {
    const space = config.board[i]!;
    return space.type === 'property' && groupSpaces(config, space.group)
      .every(j => trade.want.spaces.includes(j) || s.properties[j]!.owner === trade.from);
  });
}

/** Raise money: sell buildings first, then mortgage; give up when nothing is left. */
function raiseCash(s: GameState, config: GameConfig, by: PlayerId): Action {
  const mine = ownedSpaces(s, by);
  const sell = mine.find(i => canSell(s, config, by, i) === null);
  if (sell !== undefined) return { type: 'sell_house', by, space: sell };
  const mortgage = mine.find(i => {
    const space = config.board[i]!;
    const group = space.type === 'property' ? groupSpaces(config, space.group) : [i];
    return !s.properties[i]!.mortgaged && group.every(j => s.properties[j]!.houses === 0);
  });
  return mortgage === undefined ? { type: 'declare_bankrupt', by } : { type: 'mortgage', by, space: mortgage };
}

/**
 * The next thing one of `bots` should do, or null while the game waits on
 * somebody else. Bots buy, bid, build and answer trades, but never offer one.
 */
export function botMove(s: GameState, config: GameConfig, bots: readonly PlayerId[]): Action | null {
  const phase = s.phase;
  if (phase.kind === 'over') return null;

  const offer = s.trades.find(t => bots.includes(t.to));
  if (offer) return { type: wantsTrade(s, config, offer) ? 'accept_trade' : 'reject_trade', by: offer.to, id: offer.id };

  if (phase.kind === 'debt') return bots.includes(phase.debtor) ? raiseCash(s, config, phase.debtor) : null;

  if (phase.kind === 'auction') {
    const by = bots.find(id => id !== phase.highBidder && !phase.out.includes(id) && !s.players[id]!.bankrupt);
    if (by === undefined) return null;
    const space = config.board[phase.space]!;
    const price = 'price' in space ? space.price : 0;
    const bid = phase.high + Math.max(10, Math.round(price / 50) * 10);
    const limit = Math.min(price, s.players[by]!.cash - RESERVE);
    return bid <= limit ? { type: 'bid', by, amount: bid } : { type: 'pass_bid', by };
  }

  const by = s.current;
  if (!bots.includes(by)) return null;
  const me = s.players[by]!;

  if (phase.kind === 'awaiting_roll') {
    return me.inJail && me.jailCards > 0 ? { type: 'use_jail_card', by } : { type: 'roll', by };
  }
  if (phase.kind === 'awaiting_buy') {
    const space = config.board[phase.space]!;
    const price = 'price' in space ? space.price : 0;
    // Finishing a colour group is worth spending the reserve on.
    const completes = space.type === 'property'
      && groupSpaces(config, space.group).every(i => i === phase.space || s.properties[i]!.owner === by);
    return { type: me.cash >= price + (completes ? 0 : RESERVE) ? 'buy' : 'decline', by };
  }

  const mine = ownedSpaces(s, by);
  const build = mine.find(i => {
    const space = config.board[i]!;
    return space.type === 'property' && groupComplete(s, config, space.group, by)
      && me.cash >= space.house_cost + RESERVE && canBuild(s, config, by, i) === null;
  });
  if (build !== undefined) return { type: 'build', by, space: build };
  const lift = mine.find(i => s.properties[i]!.mortgaged && me.cash >= config.mortgageOf[i]! * 2 + RESERVE);
  return lift === undefined ? { type: 'end_turn', by } : { type: 'unmortgage', by, space: lift };
}

import type { GameConfig } from '../config/load.js';
import {
  line, type GameEvent, type GameState, type Line, type PlayerId, type Trade, type TradeSide,
} from './state.js';
import { groupSpaces } from './helpers.js';

function checkSide(
  s: GameState, config: GameConfig, owner: PlayerId, side: TradeSide, who: string,
): Line | null {
  if (!Number.isInteger(side.cash) || side.cash < 0) {
    return line('Cash offers must be whole positive amounts.');
  }
  if (side.cash > s.players[owner]!.cash) {
    return line('{who} does not have that much cash.', { who });
  }
  if (!Number.isInteger(side.jailCards) || side.jailCards < 0) return line('Invalid jail card count.');
  if (side.jailCards > s.players[owner]!.jailCards) {
    return line('{who} does not have that many jail cards.', { who });
  }

  for (const i of side.spaces) {
    const prop = s.properties[i];
    const def = config.board[i];
    if (!prop || !def) return line('That space cannot be traded.');
    if (prop.owner !== owner) return line('{who} does not own {space}.', { who, space: def.name });
    if (prop.houses > 0) return line('Sell the buildings on {space} first.', { space: def.name });
    if (def.type === 'property' && groupSpaces(config, def.group).some(j => s.properties[j]!.houses > 0)) {
      return line('Sell the buildings in the {group} group first.', { group: def.group });
    }
  }
  return null;
}

export function validateTrade(s: GameState, config: GameConfig, t: Trade): Line | null {
  if (t.from === t.to) return line('You cannot trade with yourself.');
  if (!s.players[t.to]) return line('No such player.');
  if (s.players[t.from]?.bankrupt || s.players[t.to]?.bankrupt) {
    return line('That player is out of the game.');
  }
  const all = [...t.give.spaces, ...t.want.spaces];
  if (new Set(all).size !== all.length) return line('A space appears twice in the offer.');
  return checkSide(s, config, t.from, t.give, s.players[t.from]!.name)
      ?? checkSide(s, config, t.to, t.want, s.players[t.to]!.name);
}

export function executeTrade(s: GameState, config: GameConfig, t: Trade, ev: GameEvent[]): void {
  const from = s.players[t.from]!, to = s.players[t.to]!;
  from.cash += t.want.cash - t.give.cash;
  to.cash += t.give.cash - t.want.cash;
  from.jailCards += t.want.jailCards - t.give.jailCards;
  to.jailCards += t.give.jailCards - t.want.jailCards;
  for (const i of t.give.spaces) s.properties[i]!.owner = t.to;
  for (const i of t.want.spaces) s.properties[i]!.owner = t.from;

  // A list of lines rather than a joined string: the client translates each
  // piece and joins them, so "nothing" and "jail cards" are not stuck in
  // English inside an otherwise translated sentence. A board name is its own
  // key, which no table translates, so it passes through as written.
  const describe = (side: TradeSide): Line[] => {
    const parts: Line[] = [
      ...side.spaces.map(i => line(config.board[i]!.name)),
      ...(side.cash ? [line('{c}{n}', { c: config.rules.currency, n: side.cash })] : []),
      ...(side.jailCards
        ? [line(side.jailCards > 1 ? '{n} jail cards' : '{n} jail card', { n: side.jailCards })]
        : []),
    ];
    return parts.length ? parts : [line('nothing')];
  };

  ev.push({
    line: line('{name} trades {give} to {to} for {want}.', {
      name: from.name, give: describe(t.give), to: to.name, want: describe(t.want),
    }),
  });
}

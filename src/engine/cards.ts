import type { GameConfig } from '../config/load.js';
import { line, type GameEvent, type GameState, type PlayerId } from './state.js';
import { moveTo, sendToJail } from './reduce.js';
import { charge, resolveLanding } from './landing.js';
import { transfer } from './helpers.js';

/**
 * Returns true when the card moved the player and the new space was resolved
 * (which already set the phase: a purchase offer, a debt, the end of the turn),
 * so the caller must not settle the phase again on top of it.
 */
export function drawCard(
  s: GameState, config: GameConfig, id: PlayerId, deck: 'chance' | 'chest', ev: GameEvent[],
): boolean {
  const pile = deck === 'chance' ? s.chanceDeck : s.chestDeck;
  const cards = deck === 'chance' ? config.chance : config.chest;
  const index = pile.shift();
  if (index === undefined) return false;
  const card = cards[index];
  if (!card) return false;

  const p = s.players[id]!;
  // The card's own words come from the board preset, so they are already in
  // whatever language this room is playing in.
  ev.push({
    line: line('{name} draws: {text}', { name: p.name, text: card.text }),
    fx: { kind: 'card', deck, text: card.text },
  });

  // A held jail card leaves the deck; every other card goes to the bottom.
  if (card.effect.kind !== 'get_out_free') pile.push(index);

  const e = card.effect;
  switch (e.kind) {
    case 'money':
      if (e.amount >= 0) transfer(s, config, null, id, e.amount, false, ev);
      else charge(s, config, id, null, -e.amount, ev, 'card');
      break;

    case 'pay_each':
      for (const other of s.players) {
        if (other.id !== id && !other.bankrupt) charge(s, config, id, other.id, e.amount, ev, 'card');
      }
      break;

    case 'collect_each':
      for (const other of s.players) {
        if (other.id !== id && !other.bankrupt) charge(s, config, other.id, id, e.amount, ev, 'card');
      }
      break;

    case 'move_to': {
      const target = config.board.findIndex(sp => sp.name === e.space);
      if (target < 0) break;   // impossible: validated at config load
      moveTo(s, config, id, target, ev);
      resolveLanding(s, config, id, ev);
      return true;
    }

    case 'move_rel': {
      const n = config.board.length;
      const from = p.pos;
      p.pos = ((p.pos + e.spaces) % n + n) % n;   // moving backwards past GO pays nothing
      ev.push({ fx: { kind: 'move', player: id, from, to: p.pos, passedGo: false } });
      resolveLanding(s, config, id, ev);
      return true;
    }

    // ponytail: `nearest` multiplies the board's normal rent rather than
    // replacing the utility formula, so a 10x utility card overpays when the
    // owner holds a single utility. Add a rentOverride field on GameState if
    // that ever matters at the table.
    case 'nearest': {
      const n = config.board.length;
      let target = p.pos;
      for (let step = 1; step <= n; step++) {
        const i = (p.pos + step) % n;
        if (config.board[i]!.type === e.group) { target = i; break; }
      }
      moveTo(s, config, id, target, ev);
      s.rentMultiplier = e.multiplier;
      resolveLanding(s, config, id, ev);
      s.rentMultiplier = 1;
      return true;
    }

    case 'jail':
      sendToJail(s, config, id, ev);
      break;

    case 'get_out_free':
      p.jailCards += 1;
      break;

    case 'repairs': {
      let owed = 0;
      for (const prop of Object.values(s.properties)) {
        if (prop.owner !== id) continue;
        owed += prop.houses === 5 ? e.per_hotel : prop.houses * e.per_house;
      }
      if (owed > 0) charge(s, config, id, null, owed, ev, 'card');
      break;
    }
  }
  return false;
}

import type { GameConfig } from '../config/load.js';
import type { Action } from './actions.js';
import { line, type GameEvent, type GameState, type Line, type PlayerId } from './state.js';
import { rollDie } from './rng.js';
import { groupSpaces, indexOfType, transfer } from './helpers.js';
import { resolveLanding, settlePhase } from './landing.js';
import { canBuild, canSell } from './build.js';
import { rollInJail } from './jail.js';
import { openAuction, settleAuction } from './auction.js';
import { validateTrade, executeTrade } from './trade.js';
import { trySettle, bankrupt } from './debt.js';

export type Reduced = { state: GameState; events: GameEvent[] };

/** Send a player to jail: no GO payout, doubles streak cleared. */
export function sendToJail(s: GameState, config: GameConfig, id: PlayerId, ev: GameEvent[]): void {
  const p = s.players[id]!;
  p.pos = indexOfType(config, 'jail');
  p.inJail = true;
  p.jailTurns = 0;
  s.doubles = 0;
  // Going to jail ends the turn: a doubles reroll owed from earlier is forfeit.
  s.pendingReroll = false;
  ev.push({ line: line('{name} goes to jail.', { name: p.name }), fx: { kind: 'jail', player: id } });
}

/** Move to an absolute board index, paying GO if the move wraps past it. */
export function moveTo(
  s: GameState, config: GameConfig, id: PlayerId, target: number, ev: GameEvent[],
): void {
  const p = s.players[id]!;
  const from = p.pos;
  const passedGo = target < from;
  // The move payload is emitted before the GO payout so the client animates the
  // hops first and the cash lands as the token arrives.
  ev.push({ fx: { kind: 'move', player: id, from, to: target, passedGo } });
  if (passedGo) p.lapped = true;
  if (passedGo) {
    transfer(s, config, null, id, config.rules.go_payout, false, ev);
    // Landing on GO is the same single payout as passing it. Saying "passes"
    // right above "lands on GO" reads like two separate events, which is how a
    // later Town Fund collection gets mistaken for a double GO payout.
    ev.push({ line: line(
      target === 0
        ? '{name} reaches GO and collects {c}{n}.'
        : '{name} passes GO and collects {c}{n}.',
      { name: p.name, c: config.rules.currency, n: config.rules.go_payout },
    ) });
  }
  p.pos = target;
  if (target === 0 && config.rules.go_exact_bonus > 0) {
    transfer(s, config, null, id, config.rules.go_exact_bonus, false, ev);
    ev.push({ line: line('{name} lands exactly on GO for a bonus.', { name: p.name }) });
  }
}

export function advanceTurn(s: GameState): void {
  const alive = s.players.filter(p => !p.bankrupt);
  if (alive.length <= 1) {
    s.phase = { kind: 'over', winner: alive[0]?.id ?? s.current };
    return;
  }
  let next = s.current;
  do { next = (next + 1) % s.players.length; } while (s.players[next]!.bankrupt);
  s.current = next;
  s.doubles = 0;
  s.lastRoll = null;
  s.rentMultiplier = 1;
  s.pendingReroll = false;
  s.turn += 1;
  s.phase = { kind: 'awaiting_roll' };
}

function takeDice(s: GameState): [number, number] {
  const forced = s.forcedDice.shift();
  if (forced) return forced;
  const [r1, d1] = rollDie(s.rng);
  const [r2, d2] = rollDie(r1);
  s.rng = r2;
  return [d1, d2];
}

export function reduce(state: GameState, action: Action, config: GameConfig): Reduced {
  const reject = (why: Line): Reduced => ({ state, events: [{ line: why, error: true }] });

  if (state.phase.kind === 'over') return reject(line('The game is over.'));
  if (state.players[action.by]?.bankrupt) return reject(line('Bankrupt players cannot act.'));

  const s: GameState = structuredClone(state);
  const ev: GameEvent[] = [];
  const me = s.players[action.by];
  if (!me) return reject(line('No such player.'));

  switch (action.type) {
    case 'roll': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (s.phase.kind !== 'awaiting_roll') return reject(line('You cannot roll right now.'));

      const [d1, d2] = takeDice(s);
      s.lastRoll = [d1, d2];
      ev.push({
        line: line('{name} rolls {a} and {b}.', { name: me.name, a: d1, b: d2 }),
        fx: { kind: 'dice', d1, d2 },
      });

      const snake = config.rules.snake_eyes_bonus;
      if (d1 === 1 && d2 === 1 && snake > 0) {
        transfer(s, config, null, action.by, snake, false, ev);
        ev.push({ line: line('{name} rolls snake eyes and collects {c}{n}.', {
          name: me.name, c: config.rules.currency, n: snake,
        }) });
      }

      if (me.inJail) {
        const freed = rollInJail(s, config, action.by, [d1, d2], ev);
        if (!freed) { advanceTurn(s); return { state: s, events: ev }; }
        // Leaving jail on doubles grants no extra roll, so pendingReroll stays false.
        moveTo(s, config, action.by, (me.pos + d1 + d2) % config.board.length, ev);
        resolveLanding(s, config, action.by, ev);
        return { state: s, events: ev };
      }

      if (d1 === d2) {
        s.doubles += 1;
        if (s.doubles >= 3) {
          sendToJail(s, config, action.by, ev);
          advanceTurn(s);
          return { state: s, events: ev };
        }
      }

      // Grant a bonus reroll for doubles once the landing phase this action
      // opens eventually closes back to awaiting_end. Landing doesn't always
      // resolve synchronously (awaiting_buy, debt), so the entitlement is
      // recorded on state rather than decided here; see settlePhase.
      s.pendingReroll = d1 === d2;

      moveTo(s, config, action.by, (me.pos + d1 + d2) % config.board.length, ev);
      resolveLanding(s, config, action.by, ev);
      return { state: s, events: ev };
    }

    case 'end_turn': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (s.phase.kind !== 'awaiting_end') return reject(line('You cannot end your turn right now.'));
      advanceTurn(s);
      return { state: s, events: ev };
    }

    case 'buy': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (s.phase.kind !== 'awaiting_buy') return reject(line('Nothing is for sale right now.'));
      const i = s.phase.space;
      const space = config.board[i]!;
      if (!('price' in space)) return reject(line('That space cannot be bought.'));
      if (me.cash < space.price) return reject(line('You cannot afford it.'));
      me.cash -= space.price;
      s.properties[i]!.owner = action.by;
      ev.push({ line: line('{name} buys {space} for {c}{n}.', {
        name: me.name, space: space.name, c: config.rules.currency, n: space.price,
      }) });
      settlePhase(s);
      return { state: s, events: ev };
    }

    case 'decline': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (s.phase.kind !== 'awaiting_buy') return reject(line('Nothing is for sale right now.'));
      const i = s.phase.space;
      ev.push({ line: line('{name} declines {space}.', {
        name: me.name, space: config.board[i]!.name,
      }) });
      if (config.rules.auctions_enabled) openAuction(s, config, i, ev);
      else settlePhase(s);
      return { state: s, events: ev };
    }

    case 'bid': {
      if (s.phase.kind !== 'auction') return reject(line('No auction is running.'));
      if (s.phase.out.includes(action.by)) return reject(line('You passed on this auction.'));
      if (!Number.isInteger(action.amount) || action.amount <= s.phase.high) {
        return reject(line('Your bid must be a whole number above the current bid.'));
      }
      if (action.amount > me.cash) return reject(line('You cannot bid more than your cash.'));
      s.phase = { ...s.phase, high: action.amount, highBidder: action.by };
      ev.push({ line: line('{name} bids {c}{n}.', {
        name: me.name, c: config.rules.currency, n: action.amount,
      }) });
      settleAuction(s, config, ev);
      return { state: s, events: ev };
    }

    case 'pass_bid': {
      if (s.phase.kind !== 'auction') return reject(line('No auction is running.'));
      if (s.phase.out.includes(action.by)) return reject(line('You already passed.'));
      if (s.phase.highBidder === action.by) return reject(line('You are the high bidder.'));
      s.phase = { ...s.phase, out: [...s.phase.out, action.by] };
      ev.push({ line: line('{name} passes.', { name: me.name }) });
      settleAuction(s, config, ev);
      return { state: s, events: ev };
    }

    case 'build': {
      // Before the dice: always from jail (a failed jail roll ends the turn, so
      // there is no later moment), and for everyone when the host allows it.
      const beforeRoll = s.phase.kind === 'awaiting_roll' && (me.inJail || config.rules.build_before_roll);
      if (s.phase.kind !== 'awaiting_end' && s.phase.kind !== 'debt' && !beforeRoll) {
        return reject(line('You cannot build right now.'));
      }
      const why = canBuild(s, config, action.by, action.space);
      if (why) return reject(why);
      const def = config.board[action.space]!;
      if (def.type !== 'property') return reject(line('You can only build on colour properties.'));
      const prop = s.properties[action.space]!;
      me.cash -= def.house_cost;
      if (prop.houses === 4) { s.hotels -= 1; s.houses += 4; }
      else { s.houses -= 1; }
      prop.houses += 1;
      ev.push({
        line: prop.houses === 5
          ? line('{name} builds a hotel on {space}.', { name: me.name, space: def.name })
          : line('{name} builds on {space}, now {n} house(s).', {
              name: me.name, space: def.name, n: prop.houses,
            }),
        fx: { kind: 'build', space: action.space, houses: prop.houses },
      });
      return { state: s, events: ev };
    }

    case 'sell_house': {
      const why = canSell(s, config, action.by, action.space);
      if (why) return reject(why);
      const def = config.board[action.space]!;
      if (def.type !== 'property') return reject(line('Nothing to sell there.'));
      const prop = s.properties[action.space]!;
      if (prop.houses === 5) { s.hotels += 1; s.houses -= 4; }
      else { s.houses += 1; }
      prop.houses -= 1;
      me.cash += Math.round(def.house_cost / 2);
      ev.push({
        line: line('{name} sells a building on {space}.', {
          name: me.name, space: def.name,
        }),
        fx: { kind: 'build', space: action.space, houses: prop.houses },
      });
      trySettle(s, config, ev);
      return { state: s, events: ev };
    }

    case 'pay_jail_fine': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (!me.inJail) return reject(line('You are not in jail.'));
      if (s.phase.kind !== 'awaiting_roll') return reject(line('You cannot do that right now.'));
      if (me.cash < config.rules.jail_fine) return reject(line('You cannot afford the fine.'));
      me.cash -= config.rules.jail_fine;
      me.inJail = false;
      me.jailTurns = 0;
      ev.push({ line: line('{name} pays {c}{n} to leave jail.', {
        name: me.name, c: config.rules.currency, n: config.rules.jail_fine,
      }) });
      return { state: s, events: ev };
    }

    case 'use_jail_card': {
      if (s.current !== action.by) return reject(line('Not your turn.'));
      if (!me.inJail) return reject(line('You are not in jail.'));
      if (me.jailCards < 1) return reject(line('You have no get out of jail card.'));
      me.jailCards -= 1;
      me.inJail = false;
      me.jailTurns = 0;
      ev.push({ line: line('{name} uses a get out of jail card.', { name: me.name }) });
      return { state: s, events: ev };
    }

    case 'mortgage': {
      const prop = s.properties[action.space];
      const def = config.board[action.space];
      if (!prop || !def) return reject(line('That space cannot be mortgaged.'));
      if (prop.owner !== action.by) return reject(line('You do not own that property.'));
      if (prop.mortgaged) return reject(line('That property is already mortgaged.'));
      if (prop.houses > 0) return reject(line('Sell the buildings on it first.'));
      if (def.type === 'property') {
        const siblings = groupSpaces(config, def.group);
        if (siblings.some(i => s.properties[i]!.houses > 0)) {
          return reject(line('Sell the buildings elsewhere in the group first.'));
        }
      }
      prop.mortgaged = true;
      me.cash += config.mortgageOf[action.space]!;
      ev.push({ line: line('{name} mortgages {space} for {c}{n}.', {
        name: me.name, space: def.name,
        c: config.rules.currency, n: config.mortgageOf[action.space]!,
      }) });
      trySettle(s, config, ev);
      return { state: s, events: ev };
    }

    case 'unmortgage': {
      const prop = s.properties[action.space];
      const def = config.board[action.space];
      if (!prop || !def) return reject(line('That space is not mortgageable.'));
      if (prop.owner !== action.by) return reject(line('You do not own that property.'));
      if (!prop.mortgaged) return reject(line('That property is not mortgaged.'));
      const cost = Math.round(config.mortgageOf[action.space]! * (1 + config.rules.unmortgage_interest));
      if (me.cash < cost) {
        return reject(line('You cannot afford the {c}{n} to lift the mortgage.', {
          c: config.rules.currency, n: cost,
        }));
      }
      me.cash -= cost;
      prop.mortgaged = false;
      ev.push({ line: line('{name} lifts the mortgage on {space} for {c}{n}.', {
        name: me.name, space: def.name, c: config.rules.currency, n: cost,
      }) });
      return { state: s, events: ev };
    }

    // Trades deliberately impose no phase restriction: an offer can be made
    // during another player's turn or while you are settling a debt.
    case 'propose_trade': {
      const trade = { id: s.nextTradeId, from: action.by, to: action.to, give: action.give, want: action.want };
      if (action.replaces !== undefined) {
        const old = s.trades.find(t => t.id === action.replaces);
        if (!old || old.to !== action.by || old.from !== action.to) {
          return reject(line('That counter-offer does not answer an offer made to you.'));
        }
      }
      const why = validateTrade(s, config, trade);
      if (why) return reject(why);
      s.nextTradeId += 1;
      if (action.replaces !== undefined) s.trades = s.trades.filter(t => t.id !== action.replaces);
      s.trades.push(trade);
      ev.push({ line: line(
        action.replaces !== undefined
          ? '{name} counters with a new offer to {to}.'
          : '{name} offers a trade to {to}.',
        { name: me.name, to: s.players[action.to]!.name },
      ) });
      return { state: s, events: ev };
    }

    case 'accept_trade': {
      const trade = s.trades.find(t => t.id === action.id);
      if (!trade) return reject(line('No such trade offer.'));
      if (trade.to !== action.by) return reject(line('That offer is not addressed to you.'));
      const why = validateTrade(s, config, trade);
      if (why) return reject(why);   // the reason itself says what broke
      executeTrade(s, config, trade, ev);
      s.trades = s.trades.filter(t => t.id !== action.id);
      trySettle(s, config, ev);
      return { state: s, events: ev };
    }

    case 'reject_trade': {
      const trade = s.trades.find(t => t.id === action.id);
      if (!trade) return reject(line('No such trade offer.'));
      if (trade.to !== action.by && trade.from !== action.by) return reject(line('That offer is not yours.'));
      s.trades = s.trades.filter(t => t.id !== action.id);
      ev.push({ line: line('{name} withdraws or rejects a trade offer.', { name: me.name }) });
      return { state: s, events: ev };
    }

    case 'declare_bankrupt': {
      if (s.phase.kind !== 'debt' || s.phase.debtor !== action.by) {
        return reject(line('You can only declare bankruptcy when you owe money you cannot pay.'));
      }
      bankrupt(s, config, action.by, s.phase.creditor, ev);
      return { state: s, events: ev };
    }

    default:
      // Every Action variant is handled above; this guards a stale client.
      return reject(line('Unhandled action: {type}', {
        type: (action as { type: string }).type,
      }));
  }
}

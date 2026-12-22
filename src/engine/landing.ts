import type { GameConfig } from '../config/load.js';
import { line, type EventFx, type GameEvent, type GameState, type PlayerId } from './state.js';

type PayReason = Extract<EventFx, { kind: 'pay' }>['reason'];
import { transfer } from './helpers.js';
import { rentFor } from './rent.js';
import { sendToJail, advanceTurn } from './reduce.js';
import { drawCard } from './cards.js';
import { payTowards, trySettle } from './debt.js';

/**
 * Charge a player. Pays immediately when affordable, otherwise opens the debt
 * phase. `creditor === null` means the bank (and the pot, when enabled).
 */
export function charge(
  s: GameState, config: GameConfig, debtor: PlayerId, creditor: PlayerId | null,
  amount: number, ev: GameEvent[], reason: PayReason = 'fee',
): void {
  if (amount <= 0) return;
  const p = s.players[debtor]!;
  if (p.cash >= amount) {
    transfer(s, config, debtor, creditor, amount, true, ev);
    ev.push({
      line: creditor === null
        ? line('{name} pays {c}{n}.', { name: p.name, c: config.rules.currency, n: amount })
        : line('{name} pays {c}{n} to {to}.', {
            name: p.name, c: config.rules.currency, n: amount,
            to: s.players[creditor]!.name,
          }),
      fx: { kind: 'pay', from: debtor, to: creditor, amount, reason },
    });
    return;
  }
  ev.push({ line: line('{name} owes {c}{n} and must raise the cash.', {
    name: p.name, c: config.rules.currency, n: amount,
  }) });
  // Whatever cash there is goes over now; the rest follows as it is raised.
  if (s.phase.kind === 'debt') {
    // Another debt is already open (a card charging several players at once):
    // this one waits its turn instead of overwriting it.
    const left = payTowards(s, config, { debtor, amount, creditor }, ev);
    s.phase = { ...s.phase, queue: [...(s.phase.queue ?? []), { debtor, amount: left, creditor }] };
    return;
  }
  s.phase = { kind: 'debt', debtor, amount, creditor };
  trySettle(s, config, ev);
}

/**
 * Close out the current player's action: `awaiting_end`, unless a doubles
 * reroll is still owed, in which case grant it and consume the flag instead.
 * `reduce`'s 'roll' case sets `pendingReroll` before calling `resolveLanding`;
 * this is the single place that ever turns it back into a phase, so it has
 * to be called by every path that would otherwise hardcode `awaiting_end`
 * (here, and `buy`/`decline` in reduce.ts) — including ones that resolve
 * long after the roll that triggered them, such as buying a property or
 * (from Task 17 on) clearing a debt.
 */
export function settlePhase(s: GameState): void {
  s.phase = s.pendingReroll ? { kind: 'awaiting_roll' } : { kind: 'awaiting_end' };
  s.pendingReroll = false;
}

export function resolveLanding(
  s: GameState, config: GameConfig, id: PlayerId, ev: GameEvent[],
): void {
  const p = s.players[id]!;
  const space = config.board[p.pos]!;
  ev.push({ line: line('{name} lands on {space}.', { name: p.name, space: space.name }) });

  switch (space.type) {
    case 'gotojail':
      sendToJail(s, config, id, ev);
      advanceTurn(s);
      return;

    case 'tax': {
      // A percentage is taken off the cash in hand, so a player who has just
      // been cleaned out is not pushed straight into a debt they cannot clear.
      const due = space.percent !== undefined
        ? Math.round(p.cash * space.percent / 100)
        : space.amount ?? 0;
      charge(s, config, id, null, due, ev, 'tax');
      break;
    }

    case 'freeparking':
      if (config.rules.free_parking_pot && s.pot > 0) {
        transfer(s, config, null, id, s.pot);
        ev.push({ line: line('{name} collects the {c}{n} pot.', {
          name: p.name, c: config.rules.currency, n: s.pot,
        }) });
        s.pot = 0;
      }
      break;

    case 'chance':
    case 'chest':
      if (drawCard(s, config, id, space.type, ev)) return;
      break;

    case 'property':
    case 'rail':
    case 'utility': {
      const prop = s.properties[p.pos]!;
      if (prop.owner === null) {
        if (config.rules.lap_before_buying && !p.lapped) {
          ev.push({ line: line(
            '{name} has not been round the board yet, so {space} stays on the market.',
            { name: p.name, space: space.name },
          ) });
          break;
        }
        // Offered even when the cash isn't there: the player may still mortgage
        // or trade their way to the price before choosing buy or auction.
        s.phase = { kind: 'awaiting_buy', space: p.pos };
        return;
      } else if (prop.owner !== id) {
        const owner = s.players[prop.owner]!;
        if (!config.rules.rent_while_in_jail && owner.inJail) {
          ev.push({ line: line('{name} is in jail and collects no rent.', { name: owner.name }) });
          break;
        }
        const rent = rentFor(s, config, p.pos, s.lastRoll ?? [0, 0]);
        if (rent > 0) charge(s, config, id, prop.owner, rent, ev, 'rent');
      }
      break;
    }

    default:
      break;   // go, jail (just visiting)
  }

  if (s.phase.kind !== 'debt') settlePhase(s);
}

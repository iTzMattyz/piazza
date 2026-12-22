import type { GameConfig } from '../config/load.js';
import { line, type Debt, type GameEvent, type GameState, type PlayerId } from './state.js';
import { ownedSpaces, transfer } from './helpers.js';
import { advanceTurn } from './reduce.js';
import { settlePhase } from './landing.js';

/**
 * Put every bit of cash the debtor holds toward one debt, straight away: the
 * creditor is paid as the money is raised, not once the whole sum is there.
 * Returns what is still owed.
 */
export function payTowards(s: GameState, config: GameConfig, d: Debt, ev: GameEvent[]): number {
  const p = s.players[d.debtor]!;
  const paid = Math.min(p.cash, d.amount);
  if (paid <= 0) return d.amount;
  transfer(s, config, d.debtor, d.creditor, paid, true, ev);
  const c = config.rules.currency;
  const left = d.amount - paid;
  ev.push({
    line: left === 0
      ? line('{name} settles a debt of {c}{n}.', { name: p.name, c, n: d.amount })
      : line('{name} pays {c}{n} and still owes {c}{left}.', { name: p.name, c, n: paid, left }),
  });
  return left;
}

function withQueue(d: Debt, queue: Debt[]) {
  return { kind: 'debt' as const, ...d, ...(queue.length ? { queue } : {}) };
}

/** Make the next queued debt active, or close the debt phase when none is left. */
function nextDebt(s: GameState, config: GameConfig, queue: Debt[], ev: GameEvent[]): void {
  const [next, ...rest] = queue;
  if (!next) { settlePhase(s); return; }
  s.phase = withQueue(next, rest);
  trySettle(s, config, ev);
}

/**
 * Pay down every open debt with whatever cash its debtor now holds. Called
 * when a debt opens and after anything that can bring cash in.
 */
export function trySettle(s: GameState, config: GameConfig, ev: GameEvent[]): void {
  if (s.phase.kind !== 'debt') return;
  const { debtor, creditor } = s.phase;
  // The active debt is paid first, so a player owing several people clears them in order.
  const left = payTowards(s, config, s.phase, ev);
  const queue = (s.phase.queue ?? [])
    .map(d => ({ ...d, amount: payTowards(s, config, d, ev) }))
    .filter(d => d.amount > 0);
  if (left > 0) { s.phase = withQueue({ debtor, amount: left, creditor }, queue); return; }
  nextDebt(s, config, queue, ev);
}

/** Hand the estate over and drop the player out of the game. */
export function bankrupt(
  s: GameState, config: GameConfig, debtor: PlayerId, creditor: PlayerId | null, ev: GameEvent[],
): void {
  const p = s.players[debtor]!;

  for (const i of ownedSpaces(s, debtor)) {
    const prop = s.properties[i]!;
    const def = config.board[i]!;

    if (def.type === 'property' && prop.houses > 0) {
      if (prop.houses === 5) s.hotels += 1;
      else s.houses += prop.houses;
      // Buildings are sold back to the bank; the proceeds follow the estate.
      if (creditor !== null) p.cash += Math.round(def.house_cost / 2) * prop.houses;
      prop.houses = 0;
    }

    if (creditor === null) {
      prop.owner = null;
      prop.mortgaged = false;
    } else {
      prop.owner = creditor;
    }
  }

  if (creditor !== null) {
    s.players[creditor]!.cash += p.cash;
    s.players[creditor]!.jailCards += p.jailCards;
  }
  p.cash = 0;
  p.jailCards = 0;
  p.bankrupt = true;
  s.trades = s.trades.filter(t => t.from !== debtor && t.to !== debtor);
  ev.push({
    line: creditor === null
      ? line('{name} is bankrupt.', { name: p.name })
      : line('{name} is bankrupt, and {heir} takes everything.', {
          name: p.name, heir: s.players[creditor]!.name,
        }),
  });

  const alive = s.players.filter(pl => !pl.bankrupt);
  if (alive.length === 1) {
    s.phase = { kind: 'over', winner: alive[0]!.id };
    ev.push({ line: line('{name} wins.', { name: alive[0]!.name }) });
    return;
  }
  // Debts owed by or to the bankrupt player go with them.
  const queue = s.phase.kind === 'debt'
    ? (s.phase.queue ?? []).filter(d => d.debtor !== debtor && d.creditor !== debtor)
    : [];
  // ponytail: a bankrupt current player ends the turn and drops any debts other
  // players still owe. No card can queue those against the player whose turn it is.
  if (s.current === debtor) advanceTurn(s);
  else nextDebt(s, config, queue, ev);
}

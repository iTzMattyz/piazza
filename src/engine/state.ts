import type { GameConfig } from '../config/load.js';
import { isBuyable } from '../config/schema.js';
import { shuffle } from './rng.js';

export type PlayerId = number;

export type Player = {
  id: PlayerId;
  name: string;
  token: string;
  cash: number;
  pos: number;
  inJail: boolean;
  jailTurns: number;
  jailCards: number;
  bankrupt: boolean;
  /** True once this player has been past GO. Only the lap_before_buying rule reads it. */
  lapped: boolean;
};

/** houses: 0-4 houses, 5 means a hotel. */
export type PropertyState = { owner: PlayerId | null; houses: number; mortgaged: boolean };

export type TradeSide = { cash: number; spaces: number[]; jailCards: number };
export type Trade = { id: number; from: PlayerId; to: PlayerId; give: TradeSide; want: TradeSide };

export type Debt = { debtor: PlayerId; amount: number; creditor: PlayerId | null };

export type Phase =
  | { kind: 'awaiting_roll' }
  | { kind: 'awaiting_buy'; space: number }
  /** Open outcry: any player not in `out` may bid at any time. */
  | { kind: 'auction'; space: number; high: number; highBidder: PlayerId | null; out: PlayerId[] }
  | { kind: 'awaiting_end' }
  /**
   * `queue`: further debts opened while this one was outstanding (a card that
   * charges several players at once). Each becomes the active debt in turn.
   */
  | { kind: 'debt'; debtor: PlayerId; amount: number; creditor: PlayerId | null; queue?: Debt[] }
  | { kind: 'over'; winner: PlayerId };

/** Structured payload driving the client's animation queue. Purely additive: a
 * missing fx degrades to "no animation", never to a wrong board. */
export type EventFx =
  | { kind: 'dice'; d1: number; d2: number }
  | { kind: 'move'; player: PlayerId; from: number; to: number; passedGo: boolean }
  | { kind: 'cash'; player: PlayerId; delta: number }
  | { kind: 'card'; deck: 'chance' | 'chest'; text: string }
  | { kind: 'jail'; player: PlayerId }
  /** The level a property is at after building or selling. 5 is a hotel. */
  | { kind: 'build'; space: number; houses: number }
  | {
      kind: 'pay'; from: PlayerId; to: PlayerId | null; amount: number;
      reason: 'rent' | 'tax' | 'fee' | 'card';
    };

/**
 * A line of user-facing text, kept unrendered so each client can show it in
 * its own language. `key` is the English sentence with `{slot}` placeholders,
 * which doubles as the lookup key and as the fallback when a translation is
 * missing. Names, places and card text arrive in `vars` already localised by
 * the board preset the room is playing.
 */
export type Line = { key: string; vars?: Record<string, LineVar> };

/** A slot value. A nested line (or list of them) is translated then inlined. */
export type LineVar = string | number | Line | Line[];

/** An fx-only event carries no line: it drives animation and says nothing. */
export type GameEvent = { line?: Line; error?: true; fx?: EventFx };

/** Shorthand for the engine, which builds a few dozen of these. */
export function line(key: string, vars?: Record<string, LineVar>): Line {
  return vars ? { key, vars } : { key };
}

export type GameState = {
  rng: number;
  players: Player[];
  current: PlayerId;
  /** Keyed by board index. Only buyable spaces appear. */
  properties: Record<number, PropertyState>;
  houses: number;
  hotels: number;
  /** Free Parking pot; only fed when rules.free_parking_pot is true. */
  pot: number;
  chanceDeck: number[];
  chestDeck: number[];
  /** Consecutive doubles rolled this turn. */
  doubles: number;
  lastRoll: [number, number] | null;
  /** Multiplier applied to the next rent charge, set by a "nearest" card. 1 normally. */
  rentMultiplier: number;
  /**
   * True when the current player's last roll was doubles and the bonus
   * reroll hasn't been granted yet. Landing doesn't always resolve
   * synchronously (buying a property or clearing a debt can finish later
   * than the roll that opened them), so the entitlement has to live here
   * rather than in a local variable, and survives until whichever action
   * finally closes the phase back to awaiting_end.
   */
  pendingReroll: boolean;
  phase: Phase;
  trades: Trade[];
  nextTradeId: number;
  turn: number;
  /**
   * TEST ONLY: dice come off the front of this queue while it is non-empty.
   * The server never writes it and strips it before broadcasting.
   */
  forcedDice: [number, number][];
};

export function createInitialState(
  config: GameConfig,
  players: { name: string; token: string }[],
  seed: number,
): GameState {
  const { rules } = config;
  if (players.length < rules.min_players) {
    throw new Error(`need at least min_players (${rules.min_players}) players, got ${players.length}`);
  }
  if (players.length > rules.max_players) {
    throw new Error(`at most max_players (${rules.max_players}) players, got ${players.length}`);
  }

  const properties: Record<number, PropertyState> = {};
  config.board.forEach((space, i) => {
    if (isBuyable(space)) properties[i] = { owner: null, houses: 0, mortgaged: false };
  });

  let rng = seed;
  const [r1, chanceDeck] = shuffle(rng, config.chance.map((_, i) => i));
  rng = r1;
  const [r2, chestDeck] = shuffle(rng, config.chest.map((_, i) => i));
  rng = r2;

  return {
    rng,
    players: players.map((p, id) => ({
      id, name: p.name, token: p.token,
      cash: rules.starting_money, pos: 0,
      inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false, lapped: false,
    })),
    current: 0,
    properties,
    houses: rules.house_supply,
    hotels: rules.hotel_supply,
    pot: rules.free_parking_pot ? rules.free_parking_seed : 0,
    chanceDeck,
    chestDeck,
    doubles: 0,
    lastRoll: null,
    rentMultiplier: 1,
    pendingReroll: false,
    phase: { kind: 'awaiting_roll' },
    trades: [],
    nextTradeId: 1,
    turn: 1,
    forcedDice: [],
  };
}

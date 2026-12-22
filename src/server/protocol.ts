import type { GameConfig } from '../config/load.js';
import type { Rules } from '../config/schema.js';
import type { Action } from '../engine/actions.js';
import type { EventFx, GameState, Line } from '../engine/state.js';

/** GameState minus everything a player must not see. */
export type PublicState =
  Omit<GameState, 'forcedDice' | 'chanceDeck' | 'chestDeck' | 'rng'>
  & { chanceLeft: number; chestLeft: number };

/** Player colours offered in the lobby. Shared so the client can render the
 * picker without importing the server module (which pulls in node builtins). */
/**
 * Rules the host may change per room. Everything else comes from the preset.
 * Lives here rather than in rooms.ts so the lobby can render the controls
 * without importing the server module, which pulls in node builtins.
 */
export const SETTABLE_RULES = [
  // Money
  'starting_money', 'go_payout', 'go_exact_bonus', 'snake_eyes_bonus',
  'free_parking_pot', 'free_parking_seed',
  // Property, building and debt
  'auctions_enabled', 'lap_before_buying', 'even_build_rule', 'build_without_full_set',
  'build_before_roll',
  'double_rent_full_set', 'house_supply', 'hotel_supply',
  'mortgage_rate', 'unmortgage_interest',
  // Jail
  'jail_fine', 'jail_max_turns', 'rent_while_in_jail',
  // Pace
  'turn_timer_seconds', 'auction_timer_seconds',
] as const satisfies readonly (keyof Rules)[];

export const SEAT_COLORS = [
  '#e8453c', '#3d85c8', '#31a354', '#f2b134',
  '#9b5de5', '#f15bb5', '#00bbf9', '#f79256',
] as const;

export type SeatView = {
  seat: number; name: string; online: boolean;
  /** Game piece, e.g. "Ship". Never the reconnect token. */
  piece: string;
  color: string;
};

/** One line of table talk, exactly as its author typed it. */
export type ChatLine = { seat: number; name: string; text: string; at: number };

export type RoomView = {
  code: string;
  preset: string;
  config: GameConfig;
  host: number;
  seats: SeatView[];
  started: boolean;
  state: PublicState | null;
  /** Unrendered: the client turns each line into its own language. */
  log: Line[];
  chat: ChatLine[];
  /**
   * Milliseconds left on the current decision when this view was built, or
   * null when nothing is on the clock. Deliberately a duration and not the
   * server's epoch deadline: every other player's machine has its own idea of
   * what time it is, and comparing our stamp against their `Date.now()` made
   * the auction clock read wrong — often already expired — for everyone but
   * whoever happened to be running the server.
   */
  deadlineIn: number | null;
};

export type ClientMessage =
  | { t: 'join'; room: string; name: string; token?: string }
  | { t: 'claim'; color?: string; piece?: string }
  | { t: 'settings'; overrides: Record<string, unknown> }
  | { t: 'start' }
  | { t: 'rematch' }
  /** The host, buying the player on the clock another minute. */
  | { t: 'extend' }
  | { t: 'say'; text: string }
  | { t: 'action'; action: Action };

export type ServerMessage =
  /** `seat` is null for a spectator, who then gets no reconnect token either. */
  | { t: 'joined'; room: string; seat: number | null; token?: string }
  /** `fx` drives the client's animation queue; empty for a plain resync. */
  | { t: 'room'; room: RoomView; fx: EventFx[] }
  /** Also unrendered, for the same reason the log is. */
  | { t: 'error'; message: Line };

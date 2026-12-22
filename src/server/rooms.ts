import { randomBytes } from 'node:crypto';
import { withOverrides, type GameConfig } from '../config/load.js';
import type { Action } from '../engine/actions.js';
import {
  createInitialState, line,
  type EventFx, type GameEvent, type GameState, type Line,
} from '../engine/state.js';
import { reduce } from '../engine/reduce.js';
import { settleAuction } from '../engine/auction.js';
import { botMove } from '../engine/bot.js';
import {
  SEAT_COLORS, SETTABLE_RULES, type ChatLine, type PublicState, type RoomView,
} from './protocol.js';

export { SEAT_COLORS, SETTABLE_RULES };

export type Seat = {
  seat: number;
  name: string;
  /** Reconnect secret. Never leaves the server except to its own owner. */
  token: string;
  online: boolean;
  /** Game piece claimed in the lobby, e.g. "Ship". */
  piece: string;
  color: string;
  /** Played by the server. */
  bot?: true;
};

export type Room = {
  code: string;
  /** The preset as loaded from disk; never mutated. */
  preset: GameConfig;
  /** The preset with the host's overrides applied. What the game actually uses. */
  config: GameConfig;
  overrides: Record<string, unknown>;
  seats: Seat[];
  host: number;
  state: GameState | null;
  /** Unrendered so every client can read the game in its own language. */
  log: Line[];
  /** Table talk. Player-written, so it is never translated, only escaped by React. */
  chat: ChatLine[];
  seed: number;
  /** Epoch ms when the current decision times out, or null. Task 19 sets it. */
  deadline: number | null;
  /** Epoch ms when the room last had someone connected. */
  lastSeen: number;
  /**
   * Animation payloads from the most recent accepted action. Published with the
   * broadcast that action causes, then irrelevant — a client joining later gets
   * an empty list rather than replaying somebody else's turn.
   */
  lastFx: EventFx[];
  /** Opened for one person: bots sit down and the game starts as soon as they join. */
  solo?: true;
};

const rooms = new Map<string, Room>();
const LOG_CAP = 200;
const CHAT_CAP = 60;
const CHAT_MAX_CHARS = 200;

function newCode(): string {
  let code: string;
  do {
    code = randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  } while (rooms.has(code));
  return code;
}

export function createRoom(config: GameConfig, seed = Date.now()): Room {
  const room: Room = {
    code: newCode(), preset: config, config, overrides: {}, seats: [], host: 0,
    state: null, log: [], chat: [], seed, deadline: null, lastSeen: Date.now(), lastFx: [],
  };
  rooms.set(room.code, room);
  return room;
}

export function getRoom(code: string): Room | undefined {
  return rooms.get(code.toUpperCase());
}

/**
 * A seat, or a spectator's `null` seat. Turning up to a game already in
 * progress gets you a chair by the table rather than a door in the face: the
 * board is broadcast, but the server refuses anything a seatless connection
 * tries to do (see the guard in index.ts).
 */
export function joinRoom(
  room: Room, name: string, token?: string,
): { seat: number; token: string } | { seat: null } | { error: string } {
  const existing = token ? room.seats.find(s => s.token === token) : undefined;
  if (existing) {
    existing.online = true;
    room.lastSeen = Date.now();
    return { seat: existing.seat, token: existing.token };
  }
  if (room.state) {
    // Watching keeps the room alive; nobody's game is dropped out from under
    // an audience just because the players stepped away.
    room.lastSeen = Date.now();
    return { seat: null };
  }
  if (room.seats.length >= room.config.rules.max_players) return { error: 'That room is full.' };
  const clean = name.trim().slice(0, 20) || `Player ${room.seats.length + 1}`;
  const takenPieces = new Set(room.seats.map(s => s.piece));
  const takenColors = new Set(room.seats.map(s => s.color));
  const pieces = room.config.rules.tokens;
  const seat: Seat = {
    seat: room.seats.length,
    name: clean,
    token: randomBytes(16).toString('hex'),
    online: true,
    piece: pieces.find(p => !takenPieces.has(p)) ?? pieces[0]!,
    color: SEAT_COLORS.find(c => !takenColors.has(c)) ?? SEAT_COLORS[0],
  };
  room.seats.push(seat);
  room.lastSeen = Date.now();
  return { seat: seat.seat, token: seat.token };
}

/** Fill a solo room with two bots and start, once its player has sat down. */
export function startSolo(room: Room): void {
  if (!room.solo || room.state || room.seats.length !== 1) return;
  for (const name of ['Bruno', 'Clara']) {
    joinRoom(room, name);
    room.seats.at(-1)!.bot = true;
  }
  // Nobody else is waiting, so there is no hurry.
  setSettings(room, room.host, { turn_timer_seconds: 0 });
  startGame(room, room.host);
}

/** The bots' next move, or null while it is a person's turn or nobody is there to watch. */
export function nextBotMove(room: Room): Action | null {
  if (!room.state || !room.seats.some(s => s.online && !s.bot)) return null;
  return botMove(room.state, room.config, room.seats.filter(s => s.bot).map(s => s.seat));
}

export function setOnline(room: Room, seat: number, online: boolean): void {
  const s = room.seats[seat];
  if (s) s.online = online;
  if (online || room.seats.some(x => x.online && !x.bot)) room.lastSeen = Date.now();
}

/** Returns an error line, or null on success. */
export function startGame(room: Room, seat: number): Line | null {
  if (seat !== room.host) return line('Only the host can start the game.');
  if (room.state) return line('The game has already started.');
  if (room.seats.length < room.config.rules.min_players) {
    return line('You need at least {n} players.', { n: room.config.rules.min_players });
  }
  room.state = createInitialState(
    room.config,
    room.seats.map(s => ({ name: s.name, token: s.piece })),
    room.seed,
  );
  room.log.push(line('The game begins.'));
  return null;
}

/** Returns an error message, or null on success. */
export function applyAction(room: Room, seat: number, action: Action): Line | null {
  if (!room.state) return line('The game has not started.');
  // The seat that sent it is the actor, whatever the payload claims.
  const out = reduce(room.state, { ...action, by: seat } as Action, room.config);
  const error = out.events.find(e => e.error);
  if (error) { room.lastFx = []; return error.line ?? line('That move was refused.'); }
  room.lastFx = out.events.map(e => e.fx).filter((f): f is EventFx => f !== undefined);
  room.state = out.state;
  // fx-only events carry no line at all: they drive animation and say nothing.
  room.log.push(...out.events.flatMap(e => (e.line ? [e.line] : [])));
  if (room.log.length > LOG_CAP) room.log = room.log.slice(-LOG_CAP);
  return null;
}

function publicState(state: GameState): PublicState {
  const { forcedDice, chanceDeck, chestDeck, rng, ...rest } = state;
  void forcedDice; void rng;
  return { ...rest, chanceLeft: chanceDeck.length, chestLeft: chestDeck.length };
}

export function view(room: Room, now = Date.now()): RoomView {
  return {
    code: room.code,
    preset: room.config.name,
    config: room.config,
    host: room.host,
    seats: room.seats.map(s => ({
      seat: s.seat, name: s.name, online: s.online, piece: s.piece, color: s.color,
    })),
    started: room.state !== null,
    state: room.state ? publicState(room.state) : null,
    log: room.log,
    chat: room.chat,
    deadlineIn: room.deadline === null ? null : Math.max(0, room.deadline - now),
  };
}

/** Free rooms nobody has been connected to for a while. */
export function dropEmptyRooms(now = Date.now(), maxIdleMs = 60 * 60 * 1000): void {
  for (const [code, room] of rooms) {
    if (room.seats.some(s => s.online && !s.bot)) continue;
    if (now - room.lastSeen > maxIdleMs) rooms.delete(code);
  }
}

/**
 * Claim a colour and/or game piece in the lobby. Returns an error message, or
 * null on success. Re-claiming what you already hold is a no-op, not a clash.
 */
export function claimSeat(
  room: Room, seat: number, want: { color?: string; piece?: string },
): Line | null {
  if (room.state) return line('The game has already started.');
  const me = room.seats[seat];
  if (!me) return line('No such seat.');

  if (want.color !== undefined) {
    if (!(SEAT_COLORS as readonly string[]).includes(want.color)) {
      return line('That is not a colour you can pick.');
    }
    if (room.seats.some(s => s.seat !== seat && s.color === want.color)) {
      return line('Someone already has that colour.');
    }
  }
  if (want.piece !== undefined) {
    if (!room.config.rules.tokens.includes(want.piece)) {
      return line('That is not a piece on this board.');
    }
    if (room.seats.some(s => s.seat !== seat && s.piece === want.piece)) {
      return line('Someone already has that piece.');
    }
  }

  if (want.color !== undefined) me.color = want.color;
  if (want.piece !== undefined) me.piece = want.piece;
  room.lastSeen = Date.now();
  return null;
}

/**
 * Apply the host's rule overrides. Returns an error message, or null on
 * success. Values are validated by the same schema that validates rules.toml,
 * so nothing reaches the engine that the config loader would have rejected.
 */
export function setSettings(
  room: Room, seat: number, overrides: Record<string, unknown>,
): Line | null {
  if (seat !== room.host) return line('Only the host can change the settings.');
  if (room.state) return line('The game has already started.');
  if (typeof overrides !== 'object' || overrides === null) return line('Invalid settings.');

  const merged = { ...room.overrides };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(SETTABLE_RULES as readonly string[]).includes(key)) {
      return line('{key} cannot be changed here.', { key });
    }
    merged[key] = value;
  }

  let config: GameConfig;
  try {
    config = withOverrides(room.preset, merged);
  } catch {
    return line('One of those values is not allowed.');
  }
  room.overrides = merged;
  room.config = config;
  room.lastSeen = Date.now();
  return null;
}

/**
 * Table talk. Kept out of the game log so a chatty room cannot push the moves
 * that actually happened off the end of it.
 */
export function say(room: Room, seat: number, text: string): Line | null {
  const me = room.seats[seat];
  if (!me) return line('No such seat.');
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_CHARS);
  if (!clean) return line('Say something first.');
  room.chat.push({ seat, name: me.name, text: clean, at: Date.now() });
  if (room.chat.length > CHAT_CAP) room.chat = room.chat.slice(-CHAT_CAP);
  room.lastSeen = Date.now();
  return null;
}

/**
 * Put the room back in the lobby with the same people in the same seats. Only
 * offered once the game is actually over, so the host cannot wipe a game in
 * progress; a fresh seed means the rematch is not a replay.
 */
export function rematch(room: Room, seat: number): Line | null {
  if (seat !== room.host) return line('Only the host can start a rematch.');
  if (!room.state) return line('The game has not started.');
  if (room.state.phase.kind !== 'over') return line('The game is still going.');
  room.state = null;
  room.log = [];
  room.seed = Date.now();
  room.deadline = null;
  room.lastFx = [];
  room.lastSeen = Date.now();
  return null;
}

/** How much one nudge from the host is worth. */
export const EXTENSION_MS = 60_000;

/**
 * Give whoever is on the clock another minute — somebody is at the door, or in
 * the kitchen, and the table would rather wait than have the server play their
 * turn for them. Only the host, and only while a clock is actually running.
 *
 * Extending from `now` rather than from the stored deadline matters when the
 * deadline has already slipped past and the once-a-second tick has not fired
 * yet: adding a minute to a stale stamp would hand back a clock that expires
 * immediately. The next action re-arms the timer as usual, so an extension
 * covers the decision it was granted for and not the whole turn.
 */
export function extendTurn(room: Room, seat: number, now = Date.now()): Line | null {
  if (seat !== room.host) return line('Only the host can add time.');
  if (!room.state) return line('The game has not started.');
  if (room.deadline === null) return line('Nothing is on the clock.');

  room.deadline = Math.max(room.deadline, now) + EXTENSION_MS;

  const phase = room.state.phase;
  const who = phase.kind === 'debt' ? phase.debtor
    : phase.kind === 'auction' ? null
    : room.state.current;
  room.log.push(who === null
    ? line('The auction gets another minute.')
    : line('{name} gets another minute.', { name: room.state.players[who]!.name }));
  room.lastSeen = now;
  return null;
}

export function armTimer(room: Room, now = Date.now(), action?: Action): void {
  // An auction runs on its own, much shorter clock: a table waits on one
  // bid far more often than it waits on one player's whole turn.
  const seconds = room.state?.phase.kind === 'auction'
    ? room.config.rules.auction_timer_seconds
    : room.config.rules.turn_timer_seconds;
  if (!room.state || seconds <= 0 || room.state.phase.kind === 'over') {
    room.deadline = null;
    return;
  }
  // Only a new high bid buys the table more time. Dropping out must not, or a
  // room full of passing players could keep an auction alive indefinitely.
  if (room.state.phase.kind === 'auction' && action?.type === 'pass_bid'
      && room.deadline !== null && room.deadline > now) {
    return;
  }
  room.deadline = now + seconds * 1000;
}

/** What to force on whoever is holding the game up. */
export function autoAction(room: Room): Action | null {
  const s = room.state;
  if (!s) return null;
  switch (s.phase.kind) {
    // A jailed player just rolls too: rolling from jail is always legal and
    // either frees them or burns a jail turn.
    case 'awaiting_roll':
      return { type: 'roll', by: s.current };
    case 'awaiting_buy':
      return { type: 'decline', by: s.current };
    case 'awaiting_end':
      return { type: 'end_turn', by: s.current };
    // An auction has no one player holding it up; the clock closes the whole
    // thing at once, which `tick` does directly.
    case 'auction':
      return null;
    // Deliberately harsh: an absent debtor goes bankrupt rather than stalling
    // the table. A present player has the full timer to sell, mortgage or trade.
    case 'debt':
      return { type: 'declare_bankrupt', by: s.phase.debtor };
    case 'over':
      return null;
  }
}

/** Apply the auto action if the deadline has passed. Returns true if it did. */
export function tick(room: Room, now = Date.now()): boolean {
  if (!room.state || room.deadline === null || now < room.deadline) return false;

  if (room.state.phase.kind === 'auction') {
    const ev: GameEvent[] = [];
    settleAuction(room.state, room.config, ev, true);
    room.log.push(...ev.flatMap(e => (e.line ? [e.line] : [])));
    room.lastFx = [];
    armTimer(room, now);
    return true;
  }

  const action = autoAction(room);
  if (!action) { room.deadline = null; return false; }
  const error = applyAction(room, action.by, action);
  if (error) room.log.push(line('Auto-play failed: {why}', { why: error }));
  armTimer(room, now);
  return true;
}

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseToml } from 'smol-toml';
import { z } from 'zod';
import { RulesSchema, type Rules, BoardSchema, type Board, CardsSchema, type Cards, isBuyable, type Card } from './schema.js';

/** Read one TOML file from a preset dir and validate it. Throws with file + field context. */
export function readToml<S extends z.ZodTypeAny>(dir: string, file: string, schema: S): z.output<S> {
  const path = join(dir, file);
  if (!existsSync(path)) throw new Error(`Missing ${file} in preset ${dir}`);
  let raw: unknown;
  try {
    raw = parseToml(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new Error(`${path}: invalid TOML: ${(e as Error).message}`);
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map(i => `  ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`${path}: invalid config\n${lines.join('\n')}`);
  }
  return result.data;
}

export function loadRules(dir: string): Rules {
  return readToml(dir, 'rules.toml', RulesSchema);
}

export function loadBoard(dir: string): Board {
  const { space } = readToml(dir, 'board.toml', BoardSchema);
  const path = join(dir, 'board.toml');
  const fail = (msg: string): never => { throw new Error(`${path}: ${msg}`); };

  if (space.length !== 40) fail(`board must have exactly 40 spaces, found ${space.length}`);

  for (const t of ['go', 'jail', 'gotojail'] as const) {
    const n = space.filter(s => s.type === t).length;
    if (n !== 1) fail(`board must have exactly one ${t} space, found ${n}`);
  }

  const names = new Set<string>();
  for (const s of space) {
    if (names.has(s.name)) fail(`duplicate space name "${s.name}"`);
    names.add(s.name);
  }

  for (const s of space) {
    if (s.type === 'tax' && s.amount === undefined && s.percent === undefined) {
      fail(`tax space "${s.name}" needs an amount or a percent`);
    }
  }

  const groups = new Map<string, number>();
  for (const s of space) {
    if (s.type === 'property') groups.set(s.group, (groups.get(s.group) ?? 0) + 1);
  }
  const lonely = [...groups].filter(([, n]) => n < 2).map(([g]) => g);
  if (lonely.length > 0) {
    fail(`colour group(s) with fewer than 2 members: ${lonely.map(g => `"${g}"`).join(', ')}`);
  }

  // Mortgage default depends on rules, so it is resolved in loadPreset, not here.
  return space;
}

export function loadCards(dir: string): Cards {
  return readToml(dir, 'cards.toml', CardsSchema);
}

/** Recursively readonly. Used only at the GameConfig boundary — Space/Card/Rules stay plain. */
type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
  ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

export type GameConfig = {
  readonly name: string;
  readonly rules: DeepReadonly<Rules>;
  readonly board: DeepReadonly<Board>;
  readonly chance: DeepReadonly<Card[]>;
  readonly chest: DeepReadonly<Card[]>;
  /** Mortgage value per board index; 0 where the space cannot be mortgaged. */
  readonly mortgageOf: readonly number[];
};

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v as object)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

export function loadPreset(dir: string, name: string): GameConfig {
  const rules = loadRules(dir);
  const board = loadBoard(dir);
  const cards = loadCards(dir);
  const fail = (msg: string): never => { throw new Error(`${join(dir, 'cards.toml')}: ${msg}`); };

  const names = new Set(board.map(s => s.name));
  const hasRail = board.some(s => s.type === 'rail');
  const hasUtility = board.some(s => s.type === 'utility');

  for (const [deck, list] of [['chance', cards.chance], ['chest', cards.chest]] as const) {
    for (const card of list) {
      const e = card.effect;
      if (e.kind === 'move_to' && !names.has(e.space)) {
        fail(`${deck} card "${card.text}" moves to "${e.space}", which is not a space on this board`);
      }
      if (e.kind === 'nearest') {
        if (e.group === 'rail' && !hasRail) fail(`${deck} card "${card.text}" needs a rail space; the board has none`);
        if (e.group === 'utility' && !hasUtility) fail(`${deck} card "${card.text}" needs a utility space; the board has none`);
      }
    }
  }

  const mortgageOf = board.map(s =>
    isBuyable(s) ? (s.mortgage ?? Math.round(s.price * rules.mortgage_rate)) : 0
  );

  return deepFreeze({ name, rules, board, chance: cards.chance, chest: cards.chest, mortgageOf });
}

/**
 * A copy of `base` with some rules replaced. The merged rules go back through
 * the same schema that validates the file, so a caller cannot inject a value
 * the config loader would have rejected. Throws on an invalid result.
 */
export function withOverrides(base: GameConfig, overrides: Record<string, unknown>): GameConfig {
  const rules = RulesSchema.parse({ ...base.rules, ...overrides });
  // mortgage_rate feeds a derived table, so that table is rebuilt rather than
  // carried over — otherwise changing the rate would silently do nothing.
  const mortgageOf = base.board.map(s =>
    isBuyable(s) ? (s.mortgage ?? Math.round(s.price * rules.mortgage_rate)) : 0
  );
  return deepFreeze({ ...base, rules, mortgageOf });
}

export function listPresets(root: string): GameConfig[] {
  return readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort()
    .map(name => loadPreset(join(root, name), name));
}

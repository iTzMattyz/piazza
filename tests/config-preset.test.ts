import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPreset, listPresets } from '../src/config/load.js';

const RULES = 'starting_money = 1500\nmortgage_rate = 0.5\n';
const CARDS = `
[[chance]]
text = "Advance to GO"
effect = { kind = "move_to", space = "GO" }
[[chest]]
text = "Collect 200"
effect = { kind = "money", amount = 200 }
`;

function board(): string {
  const out = [
    '[[space]]\ntype = "go"\nname = "GO"',
    '[[space]]\ntype = "property"\nname = "Via Camollia"\ngroup = "brown"\nprice = 60\nhouse_cost = 50\nrent = [2, 10, 30, 90, 160, 250]',
    '[[space]]\ntype = "property"\nname = "Via dei Montanini"\ngroup = "brown"\nprice = 60\nhouse_cost = 50\nrent = [4, 20, 60, 180, 320, 450]',
    '[[space]]\ntype = "jail"\nname = "Jail"',
    '[[space]]\ntype = "gotojail"\nname = "Go To Jail"',
    '[[space]]\ntype = "rail"\nname = "Porta Ovile"\nprice = 200\nrent = [25, 50, 100, 200]',
  ];
  while (out.length < 40) out.push(`[[space]]\ntype = "chest"\nname = "Chest ${out.length}"`);
  return out.join('\n\n');
}

function makePreset(root: string, name: string, cards = CARDS): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'rules.toml'), RULES, 'utf8');
  writeFileSync(join(dir, 'board.toml'), board(), 'utf8');
  writeFileSync(join(dir, 'cards.toml'), cards, 'utf8');
  return dir;
}

test('loadPreset assembles all three files and derives mortgage values', () => {
  const root = mkdtempSync(join(tmpdir(), 'mono-'));
  const cfg = loadPreset(makePreset(root, 'classic'), 'classic');
  assert.equal(cfg.name, 'classic');
  assert.equal(cfg.board.length, 40);
  assert.equal(cfg.mortgageOf[1], 30);   // 60 * 0.5
  assert.equal(cfg.mortgageOf[5], 100);  // rail 200 * 0.5
  assert.equal(cfg.mortgageOf[0], 0);    // GO is not mortgageable
});

test('loadPreset rejects a card naming a space that does not exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'mono-'));
  const bad = '[[chance]]\ntext = "Go to Atlantis"\neffect = { kind = "move_to", space = "Atlantis" }\n[[chest]]\ntext = "x"\neffect = { kind = "jail" }\n';
  const dir = makePreset(root, 'broken', bad);
  assert.throws(() => loadPreset(dir, 'broken'), /Atlantis/);
});

test('loadPreset rejects a nearest-utility card when the board has no utility', () => {
  const root = mkdtempSync(join(tmpdir(), 'mono-'));
  const bad = '[[chance]]\ntext = "Nearest utility"\neffect = { kind = "nearest", group = "utility", multiplier = 10 }\n[[chest]]\ntext = "x"\neffect = { kind = "jail" }\n';
  const dir = makePreset(root, 'broken2', bad);
  assert.throws(() => loadPreset(dir, 'broken2'), /utility/);
});

test('the returned config is frozen', () => {
  const root = mkdtempSync(join(tmpdir(), 'mono-'));
  const cfg = loadPreset(makePreset(root, 'classic'), 'classic');
  assert.throws(() => { (cfg.rules as { starting_money: number }).starting_money = 1; }, TypeError);
  assert.throws(() => { (cfg.board as unknown as unknown[]).push({}); }, TypeError);
  // Deep freeze: a nested space field (not just the board array itself) must also reject writes.
  assert.throws(() => { (cfg.board[1] as unknown as { price: number }).price = 999; }, TypeError);
  // Deep freeze: a nested card-effect field must also reject writes.
  assert.throws(() => { (cfg.chance[0] as unknown as { effect: { space: string } }).effect.space = 'Nowhere'; }, TypeError);
});

test('listPresets loads every subfolder sorted by name', () => {
  const root = mkdtempSync(join(tmpdir(), 'mono-'));
  makePreset(root, 'zulu');
  makePreset(root, 'alpha');
  const names = listPresets(root).map(c => c.name);
  assert.deepEqual(names, ['alpha', 'zulu']);
});

test('every shipped preset loads, cards included', () => {
  const names = listPresets('configs').map(c => c.name);
  assert.ok(names.includes('siena'));

  // A card naming a space that does not exist throws at load, so this is the
  // check that the board and its cards still agree.
  const it = loadPreset('configs/siena', 'siena');
  assert.equal(it.board.length, 40);
  assert.equal(it.rules.currency, '€');
  assert.ok(it.chance.length > 0 && it.chest.length > 0);
});

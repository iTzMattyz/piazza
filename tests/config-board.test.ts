import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadBoard } from '../src/config/load.js';

/** Build a syntactically valid 40-space board, then let callers corrupt it. */
function boardToml(extra = '', count = 40): string {
  const out: string[] = [
    '[[space]]\ntype = "go"\nname = "GO"',
    '[[space]]\ntype = "property"\nname = "Via Camollia"\ngroup = "brown"\nprice = 60\nhouse_cost = 50\nrent = [2, 10, 30, 90, 160, 250]',
    '[[space]]\ntype = "property"\nname = "Via dei Montanini"\ngroup = "brown"\nprice = 60\nhouse_cost = 50\nrent = [4, 20, 60, 180, 320, 450]',
    '[[space]]\ntype = "jail"\nname = "Jail"',
    '[[space]]\ntype = "gotojail"\nname = "Go To Jail"',
    '[[space]]\ntype = "freeparking"\nname = "Free Parking"',
    '[[space]]\ntype = "rail"\nname = "Porta Ovile"\nprice = 200\nrent = [25, 50, 100, 200]',
    '[[space]]\ntype = "utility"\nname = "Fonte Gaia"\nprice = 150\ndice_multiplier = [4, 10]',
    '[[space]]\ntype = "tax"\nname = "Income Tax"\namount = 200',
    '[[space]]\ntype = "chance"\nname = "Surprise"',
    '[[space]]\ntype = "chest"\nname = "Town Fund"',
  ];
  while (out.length < count) out.push(`[[space]]\ntype = "chance"\nname = "Surprise ${out.length}"`);
  return out.slice(0, count).join('\n\n') + '\n' + extra;
}

function preset(board: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'mono-'));
  writeFileSync(join(dir, 'board.toml'), board, 'utf8');
  return dir;
}

test('loads 40 spaces preserving order and typed fields', () => {
  const b = loadBoard(preset(boardToml()));
  assert.equal(b.length, 40);
  assert.equal(b[0]!.type, 'go');
  const p = b[1]!;
  assert.equal(p.type, 'property');
  if (p.type !== 'property') throw new Error('unreachable');
  assert.equal(p.price, 60);
  assert.deepEqual(p.rent, [2, 10, 30, 90, 160, 250]);
});

test('rejects a board that is not exactly 40 spaces', () => {
  assert.throws(() => loadBoard(preset(boardToml('', 39))), /40 spaces/);
});

test('rejects a property with the wrong number of rent tiers', () => {
  const bad = boardToml().replace('rent = [2, 10, 30, 90, 160, 250]', 'rent = [2, 10, 30]');
  assert.throws(() => loadBoard(preset(bad)), /rent/);
});

test('rejects a board with no gotojail space', () => {
  const bad = boardToml().replace('type = "gotojail"\nname = "Go To Jail"', 'type = "chance"\nname = "Surprise X"');
  assert.throws(() => loadBoard(preset(bad)), /gotojail/);
});

test('rejects a board with two GO spaces', () => {
  const bad = boardToml().replace('type = "freeparking"\nname = "Free Parking"', 'type = "go"\nname = "GO 2"');
  assert.throws(() => loadBoard(preset(bad)), /exactly one go/i);
});

test('rejects a colour group with only one member', () => {
  const bad = boardToml().replace('group = "brown"\nprice = 60\nhouse_cost = 50\nrent = [4, 20, 60, 180, 320, 450]', 'group = "lonely"\nprice = 60\nhouse_cost = 50\nrent = [4, 20, 60, 180, 320, 450]');
  assert.throws(() => loadBoard(preset(bad)), /lonely/);
});

test('rejects duplicate space names', () => {
  const bad = boardToml().replace('name = "Via dei Montanini"', 'name = "Via Camollia"');
  assert.throws(() => loadBoard(preset(bad)), /duplicate/i);
});

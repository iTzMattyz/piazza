import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRules } from '../src/config/load.js';

function preset(rules: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'mono-'));
  writeFileSync(join(dir, 'rules.toml'), rules, 'utf8');
  return dir;
}

const MINIMAL = `
starting_money = 1500
board_title = "Classic"
tokens = ["Dog", "Hat"]
`;

test('loads rules and applies defaults for omitted keys', () => {
  const r = loadRules(preset(MINIMAL));
  assert.equal(r.starting_money, 1500);
  assert.equal(r.go_payout, 200);
  assert.equal(r.auctions_enabled, true);
  assert.equal(r.jail_max_turns, 3);
  assert.equal(r.currency, '$');
  assert.deepEqual(r.tokens, ['Dog', 'Hat']);
});

test('explicit values override defaults', () => {
  const r = loadRules(preset(MINIMAL + '\ngo_payout = 400\nauctions_enabled = false\n'));
  assert.equal(r.go_payout, 400);
  assert.equal(r.auctions_enabled, false);
});

test('rejects a rules file with a bad type and names the field', () => {
  const dir = preset(MINIMAL + '\ngo_payout = "lots"\n');
  assert.throws(() => loadRules(dir), /go_payout/);
});

test('rejects max_players below min_players', () => {
  const dir = preset(MINIMAL + '\nmin_players = 6\nmax_players = 3\n');
  assert.throws(() => loadRules(dir), /max_players/);
});

test('rejects a preset with no rules.toml', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mono-'));
  assert.throws(() => loadRules(dir), /rules\.toml/);
});

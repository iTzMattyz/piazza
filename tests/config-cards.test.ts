import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCards } from '../src/config/load.js';

function preset(cards: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'mono-'));
  writeFileSync(join(dir, 'cards.toml'), cards, 'utf8');
  return dir;
}

const OK = `
[[chance]]
text = "Advance to GO"
effect = { kind = "move_to", space = "GO" }

[[chance]]
text = "Advance to the nearest station. Pay twice the rent."
effect = { kind = "nearest", group = "rail", multiplier = 2 }

[[chance]]
text = "Make general repairs: 25 per house, 100 per hotel."
effect = { kind = "repairs", per_house = 25, per_hotel = 100 }

[[chest]]
text = "Bank error in your favour. Collect 200."
effect = { kind = "money", amount = 200 }

[[chest]]
text = "Get out of jail free."
effect = { kind = "get_out_free" }
`;

test('parses both decks and all effect kinds', () => {
  const c = loadCards(preset(OK));
  assert.equal(c.chance.length, 3);
  assert.equal(c.chest.length, 2);
  assert.deepEqual(c.chance[0]!.effect, { kind: 'move_to', space: 'GO' });
  assert.deepEqual(c.chest[1]!.effect, { kind: 'get_out_free' });
});

test('rejects an unknown effect kind', () => {
  const bad = OK + '\n[[chest]]\ntext = "Teleport"\neffect = { kind = "teleport" }\n';
  assert.throws(() => loadCards(preset(bad)), /kind/);
});

test('rejects an effect missing a required field', () => {
  const bad = OK + '\n[[chest]]\ntext = "Pay"\neffect = { kind = "money" }\n';
  assert.throws(() => loadCards(preset(bad)), /amount/);
});

test('rejects an empty deck', () => {
  assert.throws(() => loadCards(preset('[[chance]]\ntext = "x"\neffect = { kind = "jail" }\n')), /chest/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, cfg, newGame } from './_fixtures.js';
import { drawCard } from '../src/engine/cards.js';
import type { GameEvent } from '../src/engine/state.js';

/** Stack the chance deck so a named card is drawn next. */
function stack(text: string) {
  const s = newGame();
  const i = cfg.chance.findIndex(c => c.text.includes(text));
  assert.notEqual(i, -1, `no chance card containing "${text}"`);
  s.chanceDeck = [i, ...s.chanceDeck.filter(x => x !== i)];
  s.lastRoll = [3, 4];
  return s;
}

test('money effect adds cash and the card returns to the bottom of the deck', () => {
  const s = stack('You sell a painting');
  const top = s.chanceDeck[0]!;
  const ev: GameEvent[] = [];
  drawCard(s, cfg, 0, 'chance', ev);
  assert.equal(s.players[0]!.cash, 1560);
  assert.equal(s.chanceDeck.at(-1), top);
  assert.equal(s.chanceDeck.length, 14);
});

test('move_to advances the player and pays GO when wrapping', () => {
  const s = stack('Go to GO');
  s.players[0]!.pos = 30;
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.pos, 0);
  assert.equal(s.players[0]!.cash, 1700);
});

test('move_rel moves backwards', () => {
  const s = stack('Go back three spaces');
  s.players[0]!.pos = 7;
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.pos, 4);
});

test('move_rel wrapping backwards past GO does not pay GO', () => {
  const s = stack('Go back three spaces');
  s.players[0]!.pos = 2;                 // back three lands on Piazza del Campo, a plain property
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.pos, 39);
  assert.equal(s.players[0]!.cash, 1500);
});

test('jail effect jails the player', () => {
  const s = stack('Go straight to jail');
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.inJail, true);
  assert.equal(s.players[0]!.pos, 10);
});

test('get_out_free gives a card and removes it from the deck until used', () => {
  const s = stack('get out of jail');
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.jailCards, 1);
  assert.equal(s.chanceDeck.length, 13);
});

test('pay_each pays every other solvent player', () => {
  const s = stack('pay each player');
  s.players.push({ id: 2, name: 'Carol', token: 'T2', cash: 1500, pos: 0, inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false, lapped: false });
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.cash, 1420);
  assert.equal(s.players[1]!.cash, 1540);
  assert.equal(s.players[2]!.cash, 1540);
});

test('repairs charges per house and per hotel', () => {
  const s = stack('Old roofs');
  s.properties[1]!.owner = 0;
  s.properties[1]!.houses = 2;
  s.properties[3]!.owner = 0;
  s.properties[3]!.houses = 5;
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.cash, 1500 - (2 * 25) - 100);
});

test('nearest rail advances to a rail and doubles the rent charged', () => {
  const s = stack('Go to the nearest one');
  s.players[0]!.pos = 7;            // next rail is Porta Romana at 15
  s.properties[15]!.owner = 1;
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.players[0]!.pos, 15);
  assert.equal(s.players[0]!.cash, 1450, 'rail rent 25, doubled');
});

test('a card that moves onto an unowned property offers it for sale', () => {
  let s = stack('Go to the nearest one');
  s.players[0]!.pos = 0;
  s.forcedDice = [[3, 4]];               // lands on Surprise at 7, card sends to Porta Romana at 15
  s = apply(s, { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.pos, 15);
  assert.deepEqual(s.phase, { kind: 'awaiting_buy', space: 15 });
});

test('a go to jail card after doubles forfeits the reroll', () => {
  let s = stack('Go straight to jail');
  s.players[0]!.pos = 1;
  s.forcedDice = [[3, 3]];               // doubles onto Surprise at 7
  s = apply(s, { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.inJail, true);
  assert.equal(s.phase.kind, 'awaiting_end');
});

test('the rent multiplier is cleared after the card resolves', () => {
  const s = stack('Go to the nearest one');
  s.players[0]!.pos = 7;
  drawCard(s, cfg, 0, 'chance', []);
  assert.equal(s.rentMultiplier, 1);
});

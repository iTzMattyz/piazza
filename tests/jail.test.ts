import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, withDice, apply, step } from './_fixtures.js';

function jailed() {
  const s = newGame();
  s.players[0]!.inJail = true;
  s.players[0]!.pos = 10;
  s.players[0]!.jailTurns = 0;
  return s;
}

test('rolling doubles in jail frees the player and moves them', () => {
  const s = apply(withDice(jailed(), [[3, 3]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.inJail, false);
  assert.equal(s.players[0]!.pos, 16);
  assert.equal(s.current, 0, 'leaving jail on doubles does not grant another roll');
});

test('failing to roll doubles keeps the player in jail and ends the turn', () => {
  const s = apply(withDice(jailed(), [[3, 4]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.inJail, true);
  assert.equal(s.players[0]!.pos, 10);
  assert.equal(s.players[0]!.jailTurns, 1);
  assert.equal(s.current, 1);
});

test('after jail_max_turns the fine is compulsory and the player moves', () => {
  const g = jailed();
  g.players[0]!.jailTurns = 2;   // this is the third failed attempt
  const s = apply(withDice(g, [[1, 2]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.inJail, false);
  assert.equal(s.players[0]!.cash, 1450);
  assert.equal(s.players[0]!.pos, 13);   // Via Roma, a plain property
});

test('paying the fine frees the player, who then rolls normally', () => {
  let s = apply(jailed(), { type: 'pay_jail_fine', by: 0 });
  assert.equal(s.players[0]!.inJail, false);
  assert.equal(s.players[0]!.cash, 1450);
  assert.equal(s.phase.kind, 'awaiting_roll');
  s = apply(withDice(s, [[1, 2]]), { type: 'roll', by: 0 });
  assert.equal(s.players[0]!.pos, 13);
});

test('paying the fine without the cash is rejected', () => {
  const s = jailed();
  s.players[0]!.cash = 10;
  assert.ok(step(s, { type: 'pay_jail_fine', by: 0 }).events.some(e => e.error));
});

test('a get out of jail card frees the player and is consumed', () => {
  const g = jailed();
  g.players[0]!.jailCards = 1;
  const s = apply(g, { type: 'use_jail_card', by: 0 });
  assert.equal(s.players[0]!.inJail, false);
  assert.equal(s.players[0]!.jailCards, 0);
  assert.equal(s.players[0]!.cash, 1500);
});

test('using a card you do not have is rejected', () => {
  assert.ok(step(jailed(), { type: 'use_jail_card', by: 0 }).events.some(e => e.error));
});

test('jail actions are rejected when you are not in jail', () => {
  assert.ok(step(newGame(), { type: 'pay_jail_fine', by: 0 }).events.some(e => e.error));
});

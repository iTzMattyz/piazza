import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPreset } from '../src/config/load.js';
import {
  createRoom, joinRoom, startGame, claimSeat, setSettings, view, SEAT_COLORS,
} from '../src/server/rooms.js';

const cfg = loadPreset('configs/siena', 'siena');

function roomWithTwo() {
  const room = createRoom(cfg, 1);
  joinRoom(room, 'Alice');
  joinRoom(room, 'Bob');
  return room;
}

test('joining assigns a distinct colour and token by default', () => {
  const seats = view(roomWithTwo()).seats;
  assert.equal(seats.length, 2);
  assert.notEqual(seats[0]!.color, seats[1]!.color);
  assert.notEqual(seats[0]!.piece, seats[1]!.piece);
  assert.ok((SEAT_COLORS as readonly string[]).includes(seats[0]!.color));
});

test('a player can claim a free colour and token', () => {
  const room = roomWithTwo();
  const held = new Set(view(room).seats.map(s => s.color));
  const free = SEAT_COLORS.find(c => !held.has(c))!;
  assert.equal(claimSeat(room, 0, { color: free, piece: 'Ship' }), null);
  assert.equal(view(room).seats[0]!.color, free);
  assert.equal(view(room).seats[0]!.piece, 'Ship');
});

test('claiming a colour another seat holds is refused', () => {
  const room = roomWithTwo();
  const taken = view(room).seats[1]!.color;
  assert.ok(claimSeat(room, 0, { color: taken }));
  assert.notEqual(view(room).seats[0]!.color, taken);
});

test('claiming a token another seat holds is refused', () => {
  const room = roomWithTwo();
  const taken = view(room).seats[1]!.piece;
  assert.ok(claimSeat(room, 0, { piece: taken }));
});

test('an unknown colour or token is refused', () => {
  const room = roomWithTwo();
  assert.ok(claimSeat(room, 0, { color: 'chartreuse' }));
  assert.ok(claimSeat(room, 0, { piece: 'Battleship of Theseus' }));
});

test('re-claiming what you already hold is allowed', () => {
  const room = roomWithTwo();
  const mine = view(room).seats[0]!.color;
  assert.equal(claimSeat(room, 0, { color: mine }), null);
});

test('claimed tokens reach the started game', () => {
  const room = roomWithTwo();
  claimSeat(room, 0, { piece: 'Ship' });
  claimSeat(room, 1, { piece: 'Duck' });
  startGame(room, 0);
  assert.equal(view(room).state!.players[0]!.token, 'Ship');
  assert.equal(view(room).state!.players[1]!.token, 'Duck');
});

test('claiming after the game starts is refused', () => {
  const room = roomWithTwo();
  startGame(room, 0);
  assert.ok(claimSeat(room, 0, { piece: 'Ship' }));
});

test('the host can override a rule and the view reports it', () => {
  const room = roomWithTwo();
  assert.equal(setSettings(room, 0, { starting_money: 2500, auctions_enabled: false }), null);
  assert.equal(view(room).config.rules.starting_money, 2500);
  assert.equal(view(room).config.rules.auctions_enabled, false);
});

test('an override actually changes the game that starts', () => {
  const room = roomWithTwo();
  setSettings(room, 0, { starting_money: 2500 });
  startGame(room, 0);
  assert.equal(view(room).state!.players[0]!.cash, 2500);
});

test('a non-host cannot change settings', () => {
  const room = roomWithTwo();
  assert.ok(setSettings(room, 1, { starting_money: 2500 }));
  assert.equal(view(room).config.rules.starting_money, 1500);
});

test('settings cannot be changed after the game starts', () => {
  const room = roomWithTwo();
  startGame(room, 0);
  assert.ok(setSettings(room, 0, { starting_money: 2500 }));
});

test('a key outside the whitelist is refused', () => {
  const room = roomWithTwo();
  assert.ok(setSettings(room, 0, { board_title: 'Hacked' } as never));
  assert.ok(setSettings(room, 0, { tokens: [] } as never));
});

test('a value the config schema would reject is refused', () => {
  const room = roomWithTwo();
  assert.ok(setSettings(room, 0, { starting_money: -5 } as never));
  assert.ok(setSettings(room, 0, { starting_money: 'heaps' } as never));
  assert.equal(view(room).config.rules.starting_money, 1500);
});

test('overrides do not leak into the preset shared by other rooms', () => {
  const a = roomWithTwo();
  setSettings(a, 0, { starting_money: 2500 });
  const b = roomWithTwo();
  assert.equal(view(b).config.rules.starting_money, 1500);
});

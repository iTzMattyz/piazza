import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cfg } from './_fixtures.js';
import { createInitialState, type GameState } from '../src/engine/state.js';
import { reduce } from '../src/engine/reduce.js';
import { canBuild } from '../src/engine/build.js';
import { withOverrides } from '../src/config/load.js';
import { SETTABLE_RULES } from '../src/server/protocol.js';
import { createRoom, joinRoom, setSettings } from '../src/server/rooms.js';

type Rules = typeof cfg.rules;

function withRules(over: Partial<Rules>) {
  return { ...cfg, rules: { ...cfg.rules, ...over } };
}

function game(config = cfg, names = ['Alice', 'Bob']): GameState {
  return createInitialState(config, names.map((n, i) => ({ name: n, token: `T${i}` })), 1);
}

/** Start on 8 so a double one lands on Jail (just visiting) and nothing else fires. */
function atEightRolling(config = cfg, dice: [number, number] = [1, 1]): GameState {
  const g = game(config);
  g.players[0]!.pos = 8;
  return { ...g, forcedDice: [dice] };
}

test('snake eyes pays a bonus, and only for a double one', () => {
  const config = withRules({ snake_eyes_bonus: 500 });
  const snake = reduce(atEightRolling(config), { type: 'roll', by: 0 }, config);
  assert.equal(snake.state.players[0]!.cash, 2000);

  const other = reduce(atEightRolling(config, [3, 3]), { type: 'roll', by: 0 }, config);
  assert.equal(other.state.players[0]!.cash, 1500, 'any other double pays nothing');
});

test('snake_eyes_bonus = 0 leaves the roll alone', () => {
  const out = reduce(atEightRolling(), { type: 'roll', by: 0 }, cfg);
  assert.equal(out.state.players[0]!.cash, 1500);
});

test('landing exactly on GO pays the bonus on top of the salary', () => {
  const config = withRules({ go_exact_bonus: 200 });
  const g = game(config);
  g.players[0]!.pos = 37;
  const out = reduce({ ...g, forcedDice: [[1, 2]] }, { type: 'roll', by: 0 }, config);
  assert.equal(out.state.players[0]!.cash, 1900, '1500 + 200 salary + 200 bonus');
});

test('the Free Parking seed only lands in the pot when the pot rule is on', () => {
  assert.equal(game(withRules({ free_parking_pot: true, free_parking_seed: 500 })).pot, 500);
  assert.equal(game(withRules({ free_parking_pot: false, free_parking_seed: 500 })).pot, 0);
});

test('free build drops the whole-colour-group requirement', () => {
  const g = game();
  g.properties[1]!.owner = 0;     // Via Camollia, without Via dei Montanini
  assert.match(canBuild(g, cfg, 0, 1)?.key ?? '', /whole colour group/);
  assert.equal(canBuild(g, withRules({ build_without_full_set: true }), 0, 1), null);
});

test('free build still respects the supply and your wallet', () => {
  const free = withRules({ build_without_full_set: true });
  const g = game(free);
  g.properties[1]!.owner = 0;
  g.houses = 0;
  assert.match(canBuild(g, free, 0, 1)?.key ?? '', /No houses left/);
});

test('a jailed owner collects no rent when the rule is off', () => {
  const config = withRules({ rent_while_in_jail: false });
  const g = game(config);
  g.properties[1]!.owner = 1;
  g.players[1]!.inJail = true;
  const out = reduce({ ...g, forcedDice: [[1, 0]] }, { type: 'roll', by: 0 }, config);
  assert.equal(out.state.players[0]!.cash, 1500, 'nothing changes hands');
  assert.equal(out.state.players[1]!.cash, 1500);
});

test('a jailed owner still collects by default', () => {
  const g = game();
  g.properties[1]!.owner = 1;
  g.players[1]!.inJail = true;
  const out = reduce({ ...g, forcedDice: [[1, 0]] }, { type: 'roll', by: 0 }, cfg);
  assert.equal(out.state.players[0]!.cash, 1498);
});

test('one lap before buying holds property off the market until you pass GO', () => {
  const config = withRules({ lap_before_buying: true });
  let s = reduce({ ...game(config), forcedDice: [[1, 0]] }, { type: 'roll', by: 0 }, config).state;
  assert.equal(s.phase.kind, 'awaiting_end', 'no offer on the first lap');
  assert.equal(s.properties[1]!.owner, null);

  // Round the board: passing GO is what marks the lap.
  s.players[0]!.pos = 37;
  s = reduce(
    { ...s, phase: { kind: 'awaiting_roll' }, forcedDice: [[1, 2]] },
    { type: 'roll', by: 0 }, config,
  ).state;
  assert.equal(s.players[0]!.lapped, true);

  s = reduce(
    { ...s, phase: { kind: 'awaiting_roll' }, forcedDice: [[1, 0]] },
    { type: 'roll', by: 0 }, config,
  ).state;
  assert.equal(s.phase.kind, 'awaiting_buy', 'and now it is for sale');
});

test('changing mortgage_rate rebuilds the mortgage table', () => {
  const half = cfg.mortgageOf[1]!;
  const tenth = withOverrides(cfg, { mortgage_rate: 0.1 }).mortgageOf[1]!;
  assert.equal(half, 30, 'Via Camollia at 60, half rate');
  assert.equal(tenth, 6, 'and the derived table follows the new rate');
});

test('every settable rule survives a round trip through the lobby', () => {
  for (const key of SETTABLE_RULES) {
    const room = createRoom(cfg, 1);
    joinRoom(room, 'Alice');
    const value = (cfg.rules as Record<string, unknown>)[key];
    assert.equal(setSettings(room, 0, { [key]: value }), null, `${key} was rejected`);
  }
});

test('a rule the schema would refuse is still refused through the lobby', () => {
  const room = createRoom(cfg, 1);
  joinRoom(room, 'Alice');
  assert.ok(setSettings(room, 0, { starting_money: -5 }), 'negative cash');
  assert.ok(setSettings(room, 0, { mortgage_rate: 9 }), 'a rate above 1');
  assert.ok(setSettings(room, 0, { board_title: 'Nope' }), 'a rule that is not on the list');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animationReducer, initialAnim, MAX_QUEUE } from '../web/src/animation.ts';
import type { EventFx } from '../src/engine/state.js';
import type { RoomView } from '../src/server/protocol.js';

/** A RoomView stand-in: the reducer only ever stores and swaps these. */
const snap = (n: number) => ({ code: 'AAAAA', log: [`snapshot ${n}`] } as unknown as RoomView);

const dice = (d1: number, d2: number): EventFx => ({ kind: 'dice', d1, d2 });
const move = (to: number): EventFx =>
  ({ kind: 'move', player: 0, from: 0, to, passedGo: false });

test('the first snapshot renders immediately, with nothing queued', () => {
  const s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  assert.equal(s.display, s.server);
  assert.equal(s.queue.length, 0);
  assert.equal(s.busy, false);
});

test('a snapshot carrying fx holds the display back until the queue drains', () => {
  let s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  const first = s.display;
  s = animationReducer(s, { type: 'snapshot', room: snap(2), fx: [dice(3, 4), move(7)] });
  assert.equal(s.display, first, 'still rendering the old snapshot');
  assert.equal(s.queue.length, 2);
  assert.equal(s.busy, true);
});

test('draining plays events in order and then catches up to the server', () => {
  let s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  const target = snap(2);
  s = animationReducer(s, { type: 'snapshot', room: target, fx: [dice(3, 4), move(7)] });

  assert.deepEqual(s.queue[0], dice(3, 4));
  s = animationReducer(s, { type: 'played' });
  assert.deepEqual(s.queue[0], move(7));
  assert.equal(s.display !== target, true, 'not caught up mid-drain');

  s = animationReducer(s, { type: 'played' });
  assert.equal(s.queue.length, 0);
  assert.equal(s.display, target);
  assert.equal(s.busy, false);
});

test('snapshots arriving mid-drain append rather than interrupt', () => {
  let s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  s = animationReducer(s, { type: 'snapshot', room: snap(2), fx: [dice(1, 2)] });
  const latest = snap(3);
  s = animationReducer(s, { type: 'snapshot', room: latest, fx: [move(5)] });
  assert.equal(s.queue.length, 2);
  assert.equal(s.server, latest, 'the newest snapshot is the truth');

  s = animationReducer(s, { type: 'played' });
  s = animationReducer(s, { type: 'played' });
  assert.equal(s.display, latest);
});

test('a backlog past the cap is dropped and the board jumps to the truth', () => {
  let s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  const flood = Array.from({ length: MAX_QUEUE + 5 }, (_, i) => move(i + 1));
  const latest = snap(2);
  s = animationReducer(s, { type: 'snapshot', room: latest, fx: flood });
  assert.equal(s.queue.length, 0, 'the backlog is abandoned, not played faster');
  assert.equal(s.display, latest);
  assert.equal(s.busy, false);
});

test('playing with an empty queue is a no-op rather than a crash', () => {
  const s = animationReducer(initialAnim, { type: 'played' });
  assert.equal(s, initialAnim);
});

test('a snapshot with no fx at all still updates the board', () => {
  let s = animationReducer(initialAnim, { type: 'snapshot', room: snap(1), fx: [] });
  const next = snap(2);
  s = animationReducer(s, { type: 'snapshot', room: next, fx: [] });
  assert.equal(s.display, next);
  assert.equal(s.busy, false);
});

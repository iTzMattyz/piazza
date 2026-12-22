import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveView, VIEWS } from '../web/src/view.ts';

test('the default view is 3d', () => {
  assert.equal(resolveView(null), '3d');
  assert.equal(resolveView(undefined), '3d');
});

test('a stored preference round-trips', () => {
  assert.equal(resolveView('3d'), '3d');
  assert.equal(resolveView('flat'), 'flat');
});

test('anything unknown falls back to the default', () => {
  assert.equal(resolveView('isometric'), '3d');
  assert.equal(resolveView(''), '3d');
});

test('every advertised view is resolvable', () => {
  for (const v of VIEWS) assert.equal(resolveView(v.id), v.id);
});

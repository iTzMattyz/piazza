import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLang, LANGS, resolveLang, setLang, t, tl } from '../web/src/i18n.ts';

test('a stored language is kept, anything unknown falls back to English', () => {
  for (const l of LANGS) assert.equal(resolveLang(l.id), l.id);
  assert.equal(resolveLang(null), 'en');
  assert.equal(resolveLang('klingon'), 'en');
});

test('English is the key, so an untranslated string still reads as a sentence', () => {
  assert.equal(getLang(), 'en');
  assert.equal(t('Roll'), 'Roll');
  assert.equal(t('Not in any table'), 'Not in any table');
  assert.equal(t('Pay {c}{n}', { c: '$', n: 50 }), 'Pay $50');
});

test('Italian translates known strings and keeps the slots filled', () => {
  setLang('it');
  try {
    assert.equal(t('Roll'), 'Tira');
    assert.equal(t('Pay {c}{n}', { c: '$', n: 50 }), 'Paga $50');
    assert.equal(t('Not in any table'), 'Not in any table');
    // A missing variable leaves the slot alone rather than printing "undefined".
    assert.equal(t('Pay {c}{n}', { c: '$' }), 'Paga ${n}');
  } finally {
    setLang('en');
  }
});

test('a line whose slot holds another line is translated all the way down', () => {
  setLang('it');
  try {
    // What executeTrade emits: a list of lines inside one sentence.
    assert.equal(
      t('{name} trades {give} to {to} for {want}.', {
        name: 'Alice',
        give: [{ key: 'Via Roma' }, { key: '{c}{n}', vars: { c: '€', n: 50 } }],
        to: 'Bob',
        want: [{ key: 'nothing' }],
      }),
      'Alice dà Via Roma, €50 a Bob in cambio di niente.',
    );
    assert.equal(tl({ key: '{name} passes.', vars: { name: 'Bob' } }), 'Bob passa.');
  } finally {
    setLang('en');
  }
});

// Checks the interface wording: every entry exists in each language with the same kind (text,
// or a function of a count), the language a page starts in, and how dates are written.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, dateLocale, dictionaries, pickLang, translator, weekStart } from '../src/i18n.ts';

test('the switch offers French, English and Kreyòl, in that order', () => {
  assert.deepEqual([...LANGS], ['fr', 'en', 'ht']);
});

test('every English entry exists in French and Kreyòl, of the same kind, and none is empty', () => {
  const en = dictionaries.en;
  for (const lang of ['fr', 'ht']) {
    const other = dictionaries[lang];
    assert.deepEqual(Object.keys(other).sort(), Object.keys(en).sort(), `${lang}: the same entries as English`);
    for (const [key, value] of Object.entries(en)) {
      assert.equal(typeof other[key], typeof value, `${lang}.${key}: same kind as English`);
      for (const n of [0, 1, 2, 7]) {
        const text = typeof other[key] === 'function' ? other[key](n) : other[key];
        assert.ok(typeof text === 'string' && text.trim().length > 0, `${lang}.${key}(${n}) is a non-empty text`);
      }
    }
  }
});

test('an entry that counts shows the count it is given', () => {
  for (const lang of LANGS) {
    for (const [key, value] of Object.entries(dictionaries[lang])) {
      if (typeof value !== 'function') continue;
      assert.ok(value(7).includes('7'), `${lang}.${key}(7) shows 7: ${value(7)}`);
    }
  }
});

test('a missing entry falls back to English, then to its key', () => {
  const t = translator('ht');
  assert.equal(t('signIn'), 'Konekte ak GitHub');
  assert.equal(t('no-such-entry'), 'no-such-entry');
});

test('the language a page starts in: saved, then the browser, then the site, then English', () => {
  assert.equal(pickLang('ht', ['fr-CA'], 'en'), 'ht');
  assert.equal(pickLang('xx', ['ht-HT', 'fr'], 'en'), 'ht');
  assert.equal(pickLang(null, ['en-US', 'fr-CA'], 'en'), 'fr');
  assert.equal(pickLang(null, ['en-CA'], 'fr'), 'fr');
  assert.equal(pickLang(null, ['en-CA'], 'ht'), 'ht');
  assert.equal(pickLang(null, ['es'], 'xx'), 'en');
  assert.equal(pickLang(undefined, [], undefined), 'en');
});

test('dates: French as in Canada, Kreyòl in Haiti\'s French (browsers have no Kreyòl dates), English as in Canada', () => {
  assert.equal(dateLocale('fr'), 'fr-CA');
  assert.equal(dateLocale('ht'), 'fr-HT');
  assert.equal(dateLocale('en'), 'en-CA');
  assert.deepEqual(LANGS.map(weekStart), [1, 0, 1]);
});

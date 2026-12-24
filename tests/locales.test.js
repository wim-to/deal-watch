import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const LOCALES = ['de', 'en', 'es', 'fr', 'it', 'nl'];
const messages = Object.fromEntries(LOCALES.map((l) => [l, JSON.parse(read(`_locales/${l}/messages.json`))]));
const keys = Object.keys(messages.en).sort();

test('every language has every string and the same placeholders', () => {
  for (const locale of LOCALES) {
    assert.deepEqual(Object.keys(messages[locale]).sort(), keys, locale);
    for (const key of keys) {
      const text = messages[locale][key].message;
      assert.ok(text.trim(), `${locale}: ${key}`);
      const placeholders = (s) => (s.match(/\$\d/g) || []).sort();
      assert.deepEqual(placeholders(text), placeholders(messages.en[key].message), `${locale}: ${key}`);
    }
    assert.ok(messages[locale].extensionDescription.message.length <= 132, locale);
  }
});

test('every string is used, and every used string exists', () => {
  const used = new Set();
  for (const [, key] of read('popup/popup.html').matchAll(/data-i18n="([^"]+)"/g)) used.add(key);
  for (const [, key] of read('popup/popup.js').matchAll(/\bt\('([A-Za-z]+)'/g)) used.add(key);
  for (const [, key] of read('manifest.json').matchAll(/__MSG_(\w+)__/g)) used.add(key);
  assert.deepEqual([...used].sort(), keys);
});

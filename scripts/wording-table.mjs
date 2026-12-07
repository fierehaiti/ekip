#!/usr/bin/env node
// Prints the interface wording as one Markdown table, English, French and Kreyòl side by
// side, for a reader who corrects a language in one pass. An entry that counts is shown for 1
// and for 3. Entries named with --unsure are marked "?" in the first column.
//
//   node scripts/wording-table.mjs [--unsure key1,key2] > wording.md
import { dictionaries } from '../src/i18n.ts';

const at = process.argv.indexOf('--unsure');
const unsure = new Set(at > -1 ? String(process.argv[at + 1] ?? '').split(',').filter(Boolean) : []);
const cell = (e) => {
  const text = typeof e === 'function' ? `${e(1)} / ${e(3)}` : String(e ?? '');
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
};
console.log('| ? | Entry | English | Français | Kreyòl |');
console.log('| --- | --- | --- | --- | --- |');
for (const key of Object.keys(dictionaries.en)) {
  console.log(`| ${unsure.has(key) ? '?' : ''} | \`${key}\` | ${cell(dictionaries.en[key])} | ${cell(dictionaries.fr[key])} | ${cell(dictionaries.ht[key])} |`);
}

#!/usr/bin/env node
// NFR-010: fails when a message key exists in one locale file but not in the other, or a value is empty.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const locales = ['ar', 'en'];
const dir = path.resolve(import.meta.dirname, '..', 'messages');

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) =>
    value !== null && typeof value === 'object'
      ? flatten(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, value]],
  );
}

const catalogs = Object.fromEntries(
  locales.map((l) => [l, new Map(flatten(JSON.parse(readFileSync(path.join(dir, `${l}.json`), 'utf8'))))]),
);

const problems = [];
for (const l of locales) {
  for (const [key, value] of catalogs[l]) {
    if (typeof value !== 'string' || value.trim() === '')
      problems.push(`${l}: "${key}" is empty or not a string`);
    for (const other of locales) {
      if (other !== l && !catalogs[other].has(key))
        problems.push(`${other}: missing key "${key}" (present in ${l})`);
    }
  }
}

if (problems.length > 0) {
  process.stderr.write(`i18n check failed:\n${problems.map((p) => `  - ${p}`).join('\n')}\n`);
  process.exit(1);
}
process.stdout.write(`i18n check passed: ${catalogs.en.size} keys in ${locales.join(', ')}\n`);

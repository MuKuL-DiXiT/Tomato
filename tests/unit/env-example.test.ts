import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ENV_KEYS, loadConfig } from '../../src/config.js';

const example = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
const entries = [...example.matchAll(/^([A-Z_]+)=(.*)$/gm)].map(([, k, v]) => [k!, v!] as const);

it('lists every variable the config reads, and nothing else', () => {
  expect(entries.map(([key]) => key).sort()).toEqual([...ENV_KEYS].sort());
});

it('changes nothing when copied to .env unedited', () => {
  expect(loadConfig(Object.fromEntries(entries))).toEqual(loadConfig({}));
});

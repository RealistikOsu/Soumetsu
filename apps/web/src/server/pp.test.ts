import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

mock.module('$server/db', () => ({
  db: { beatmaps: { findUnique: async () => ({ max_combo: 500 }) } }
}));

const { fullComboPp } = await import('./pp');

const realFetch = globalThis.fetch;
let bodies: { mods: number; lazer_mods: unknown }[][] = [];

beforeEach(() => {
  bodies = [];
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify([{ pp: 123 }]));
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('fullComboPp', () => {
  test('leaves out settings a mod has none of', async () => {
    const counts = { n300: 100, n100: 0, n50: 0, geki: 0, katu: 0, miss: 2 };
    const pp = await fullComboPp(
      1,
      0,
      [
        { acronym: 'HD', settings: null },
        { acronym: 'DT', settings: { speed_change: 1.2 } }
      ],
      counts
    );
    expect(pp).toBe(123);
    expect(bodies[0][0].mods).toBe(72);
    expect(bodies[0][0].lazer_mods).toStrictEqual([
      { acronym: 'HD' },
      { acronym: 'DT', settings: { speed_change: 1.2 } }
    ]);
  });
});

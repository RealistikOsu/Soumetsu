import { beforeEach, describe, expect, mock, test } from 'bun:test';

let queries = 0;
let failing = false;
let keys: Record<string, string> = {};

mock.module('$server/db', () => ({
  db: {
    $queryRaw: async () => {
      queries++;
      if (failing) throw new Error('down');
      await new Promise((resolve) => setTimeout(resolve, 5));
      return [
        { userId: 1, plays: 3n },
        { userId: 2, plays: 8n }
      ];
    }
  }
}));

mock.module('$server/redis', () => ({
  redis: {
    get: async (key: string) => keys[key] ?? null,
    del: async (key: string) => {
      delete keys[key];
      return 1;
    },
    set: async (key: string, value: string, ...args: (string | number)[]) => {
      if (args.includes('NX') && key in keys) return null;
      keys[key] = value;
      return 'OK';
    }
  }
}));

const { dedication, topPercent } = await import('./dedication');

beforeEach(() => {
  queries = 0;
  failing = false;
  keys = {};
});

describe('topPercent', () => {
  const counts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  test('the busiest of ten is the top tenth', () => {
    expect(topPercent(counts, 10)).toBe(10);
  });

  test('the quietest is the whole field', () => {
    expect(topPercent(counts, 1)).toBe(100);
  });

  test('ties share the best rank among them', () => {
    expect(topPercent([5, 5, 5, 5], 5)).toBe(25);
  });
});

describe('dedication', () => {
  test('concurrent callers share one count', async () => {
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => dedication(2026, 32)));
    expect(queries).toBe(4);
    expect(new Set(results).size).toBe(1);
    expect(results[0]).toBe(50);
  });

  test('a warm cache needs no queries', async () => {
    keys['wrapped:2026:counts'] = JSON.stringify([3, 8]);
    expect(await dedication(2026, 8)).toBe(50);
    expect(queries).toBe(0);
  });

  test('a waiting caller picks up what the lock holder stores', async () => {
    keys['wrapped:2026:lock'] = '1';
    setTimeout(() => {
      keys['wrapped:2026:counts'] = JSON.stringify([3, 8]);
    }, 100);
    expect(await dedication(2026, 8)).toBe(50);
    expect(queries).toBe(0);
  });

  test('a failed count resolves to null and frees the lock', async () => {
    failing = true;
    const error = console.error;
    console.error = () => {};
    try {
      expect(await Promise.all([dedication(2026, 5), dedication(2026, 5)])).toEqual([null, null]);
    } finally {
      console.error = error;
    }
    expect(keys['wrapped:2026:lock']).toBeUndefined();
  });

  test('no plays has no ranking', async () => {
    expect(await dedication(2026, 0)).toBeNull();
  });
});

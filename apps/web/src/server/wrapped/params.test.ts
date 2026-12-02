import { describe, expect, mock, test } from 'bun:test';
import { Failure } from '$server/respond';

mock.module('$server/auth', () => ({ requireCaller: async () => ({ id: 1 }) }));

const { paramsOf } = await import('./params');

function status(params: { year?: string; id?: string }) {
  try {
    paramsOf(params);
  } catch (error) {
    return error instanceof Failure ? error.status : String(error);
  }
  return 200;
}

describe('paramsOf', () => {
  test('reads positive whole numbers', () => {
    expect(paramsOf({ year: '2026', id: '2147483647' })).toEqual({ year: 2026, id: 2147483647 });
  });

  test('anything else is a 404', () => {
    for (const id of ['0', '-1', '1.5', 'abc', '2147483648', '99999999999999999999']) {
      expect(status({ year: '2026', id })).toBe(404);
    }
    expect(status({ year: '2147483648', id: '1' })).toBe(404);
  });
});

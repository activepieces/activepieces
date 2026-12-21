import { describe, expect, test } from 'vitest';
import { runChat } from './helpers';

describe('PIE-1119 chat trigger flattens repeated file[n] parts', () => {
  test('array value under one key gives a flat list', async () => {
    const [out] = await runChat({ chatId: 'c1', message: 'hi', 'file[0]': ['a', 'b'], 'file[1]': 'c' });
    expect(out).toEqual({ sessionId: 'c1', message: 'hi', files: ['a', 'b', 'c'] });
  });
});

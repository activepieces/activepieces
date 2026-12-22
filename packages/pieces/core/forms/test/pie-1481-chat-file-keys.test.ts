import { describe, expect, test } from 'vitest';
import { runChat } from './helpers';

describe('PIE-1481 chat trigger ignores non file[n] keys', () => {
  test.each(['file', 'files', 'fileName', 'file[]', 'file[x]'])('key %s does not crash and is ignored', async (key) => {
    const [out] = await runChat({ chatId: 'c1', message: 'hi', [key]: 'v' });
    expect(out).toEqual({ sessionId: 'c1', message: 'hi', files: [] });
  });

  test('file[n] keys are kept in index order', async () => {
    const [out] = await runChat({ chatId: 'c1', message: 'hi', 'file[10]': 'b', 'file[2]': 'a', fileName: 'x' });
    expect(out).toEqual({ sessionId: 'c1', message: 'hi', files: ['a', 'b'] });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { newVoiceTrigger } from '../src/lib/triggers/new-voice';

function createStore({ initial }: { initial: Record<string, unknown> }) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: vi.fn(async (key: string) => data.get(key) ?? null),
    put: vi.fn(async (key: string, value: unknown) => {
      data.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

describe('new voice trigger', () => {
  it('keeps the stored voice ids when it is disabled', async () => {
    const store = createStore({ initial: { known_voice_ids: ['voice_1', 'voice_2'] } });
    await Reflect.apply(newVoiceTrigger.onDisable, undefined, [{ store }]);
    expect(store.delete).not.toHaveBeenCalled();
    expect(store.data.get('known_voice_ids')).toEqual(['voice_1', 'voice_2']);
  });
});

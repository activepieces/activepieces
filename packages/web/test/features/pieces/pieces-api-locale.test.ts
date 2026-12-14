import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  i18n: { language: 'ja' as string | undefined },
  get: vi.fn(),
}));

vi.mock('i18next', () => ({
  default: mocks.i18n,
  t: (key: string) => key,
}));

vi.mock('@/components/ui/sonner', () => ({ internalErrorToast: vi.fn() }));

vi.mock('@/lib/api', () => ({ api: { get: mocks.get } }));

import { piecesApi } from '@/features/pieces/api/pieces-api';

function sentLocale() {
  return mocks.get.mock.calls[0][1].locale;
}

describe('piecesApi.get locale', () => {
  beforeEach(() => {
    mocks.i18n.language = 'ja';
    mocks.get.mockReset().mockResolvedValue({});
  });

  it('asks for the active language when the caller names none', async () => {
    await piecesApi.get({ name: '@activepieces/piece-openai' });

    expect(sentLocale()).toBe('ja');
  });

  it('keeps the language the caller asked for', async () => {
    await piecesApi.get({ name: '@activepieces/piece-openai', locale: 'de' });

    expect(sentLocale()).toBe('de');
  });

  it('asks for English before the language is known', async () => {
    mocks.i18n.language = undefined;

    await piecesApi.get({ name: '@activepieces/piece-openai' });

    expect(sentLocale()).toBe('en');
  });
});

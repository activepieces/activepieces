import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const i18n: { language: string | undefined; resolvedLanguage?: string } = {
    language: 'ja',
  };
  return { i18n, get: vi.fn() };
});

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
    mocks.i18n.resolvedLanguage = 'ja';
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

  it('asks for the language the UI resolved a regional code to', async () => {
    mocks.i18n.language = 'ja-JP';
    mocks.i18n.resolvedLanguage = 'ja';

    await piecesApi.get({ name: '@activepieces/piece-openai' });

    expect(sentLocale()).toBe('ja');
  });

  it('asks for English before the language is known', async () => {
    mocks.i18n.language = undefined;
    mocks.i18n.resolvedLanguage = undefined;

    await piecesApi.get({ name: '@activepieces/piece-openai' });

    expect(sentLocale()).toBe('en');
  });

  it('asks for English when the active language is not supported', async () => {
    mocks.i18n.language = 'xx';
    mocks.i18n.resolvedLanguage = undefined;

    await piecesApi.get({ name: '@activepieces/piece-openai' });

    expect(sentLocale()).toBe('en');
  });
});

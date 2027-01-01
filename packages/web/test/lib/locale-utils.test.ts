// @vitest-environment jsdom
import { LocalesEnum } from '@activepieces/core-utils';
import { describe, expect, it } from 'vitest';

import { localeUtils, localesMap } from '@/lib/locale-utils';

describe('localesMap', () => {
  it('lists Arabic with its native name', () => {
    expect(localesMap[LocalesEnum.ARABIC]).toBe('العربية');
  });
});

describe('localeUtils.applyDocumentLocale', () => {
  it('sets rtl for Arabic', () => {
    localeUtils.applyDocumentLocale('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('sets ltr for English', () => {
    localeUtils.applyDocumentLocale('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });
});

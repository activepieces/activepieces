// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import { searchCommandUtils } from '@/app/components/global-search/search-commands';

describe('searchCommandUtils.isSentence', () => {
  it('treats three or more words, or a question, as a sentence for the Assistant', () => {
    expect(searchCommandUtils.isSentence('which flows email customers')).toBe(
      true,
    );
    expect(searchCommandUtils.isSentence('why?')).toBe(true);
  });

  it('treats a short name as a search', () => {
    expect(searchCommandUtils.isSentence('hubspot')).toBe(false);
    expect(searchCommandUtils.isSentence('stripe sync')).toBe(false);
  });
});

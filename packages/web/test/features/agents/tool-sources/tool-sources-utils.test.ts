import { describe, expect, it } from 'vitest';

import { toolSourcesUtils } from '@/features/agents/tool-sources/tool-sources-utils';

describe('toolSourcesUtils', () => {
  it('starts each job on the platform default', () => {
    expect(toolSourcesUtils.choiceOf({ value: null, job: 'search' })).toBe(
      'default',
    );
    expect(
      toolSourcesUtils.choiceOf({ value: { images: 'model' }, job: 'search' }),
    ).toBe('default');
  });

  it('keeps the other jobs when one changes', () => {
    expect(
      toolSourcesUtils.withChoice({
        value: { images: 'model' },
        job: 'search',
        choice: 'service:tavily',
      }),
    ).toEqual({ images: 'model', search: 'service:tavily' });
  });

  it('drops a job set back to the default, and clears to null when none are left', () => {
    expect(
      toolSourcesUtils.withChoice({
        value: { search: 'model', scrape: 'fetch' },
        job: 'search',
        choice: 'default',
      }),
    ).toEqual({ scrape: 'fetch' });
    expect(
      toolSourcesUtils.withChoice({
        value: { search: 'model' },
        job: 'search',
        choice: 'default',
      }),
    ).toBeNull();
  });

  it('marks a pick that is no longer listed as stale', () => {
    const options = [
      { value: 'default', label: 'Platform default' },
      { value: 'model', label: "Model's own search" },
    ];
    expect(
      toolSourcesUtils.isStale({ options, choice: 'service:tavily' }),
    ).toBe(true);
    expect(toolSourcesUtils.isStale({ options, choice: 'model' })).toBe(false);
  });

  it('reads what the platform default resolves to from its label', () => {
    expect(
      toolSourcesUtils.defaultDetail('Platform default (OpenAI key search)'),
    ).toBe('OpenAI key search');
    expect(toolSourcesUtils.defaultDetail("Model's own search")).toBeNull();
  });
});

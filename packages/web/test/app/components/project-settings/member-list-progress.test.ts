import { describe, expect, it } from 'vitest';

import {
  hasAllPages,
  memberListProgress,
} from '@/app/components/project-settings/members/member-list-progress';

describe('memberListProgress', () => {
  it('ends the list when the user cannot list platform admins', () => {
    const progress = memberListProgress({
      sources: [
        { query: source({ name: 'invites' }), enabled: true },
        { query: source({ name: 'members' }), enabled: true },
      ],
      admins: admins({ needed: false }),
    });
    expect(progress.hasMore).toBe(false);
    expect(progress.waitingForAdmins).toBe(false);
  });

  it('waits for platform admins after the last member page', () => {
    const progress = memberListProgress({
      sources: [{ query: source({ name: 'members' }), enabled: true }],
      admins: admins({ needed: true, isSuccess: false, isFetching: true }),
    });
    expect(progress.hasMore).toBe(true);
    expect(progress.waitingForAdmins).toBe(true);
    expect(progress.isFetchingMore).toBe(true);
  });

  it('pages the first unfinished source and skips disabled ones', () => {
    const progress = memberListProgress({
      sources: [
        {
          query: source({ name: 'disabled', isSuccess: false }),
          enabled: false,
        },
        { query: source({ name: 'invites' }), enabled: true },
        {
          query: source({ name: 'members', hasNextPage: true }),
          enabled: true,
        },
      ],
      admins: admins({ needed: true }),
    });
    expect(progress.current?.name).toBe('members');
  });

  it('keeps paging while old search results are on screen', () => {
    const progress = memberListProgress({
      sources: [
        {
          query: source({ name: 'members', isPlaceholderData: true }),
          enabled: true,
        },
      ],
      admins: admins({ needed: true }),
    });
    expect(progress.current?.name).toBe('members');
    expect(progress.hasMore).toBe(true);
  });

  it('reports a failed page, and a failed admin load at the end', () => {
    expect(
      memberListProgress({
        sources: [
          {
            query: source({ name: 'members', isSuccess: false, isError: true }),
            enabled: true,
          },
        ],
        admins: admins({ needed: true }),
      }).loadMoreFailed,
    ).toBe(true);
    expect(
      memberListProgress({
        sources: [{ query: source({ name: 'members' }), enabled: true }],
        admins: admins({ needed: true, isSuccess: false, isError: true }),
      }).loadMoreFailed,
    ).toBe(true);
  });
});

describe('hasAllPages', () => {
  it('keeps showing old search results while new ones load', () => {
    expect(
      hasAllPages({
        query: source({ name: 'invites', isPlaceholderData: true }),
        enabled: true,
      }),
    ).toBe(true);
  });

  it('waits while a source has more pages', () => {
    expect(
      hasAllPages({
        query: source({ name: 'invites', hasNextPage: true }),
        enabled: true,
      }),
    ).toBe(false);
  });
});

function source(overrides: Partial<Source> & { name: string }): Source {
  return {
    isSuccess: true,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    hasNextPage: false,
    ...overrides,
  };
}

function admins(overrides: Partial<Admins>): Admins {
  return {
    needed: true,
    isSuccess: true,
    isError: false,
    isFetching: false,
    ...overrides,
  };
}

type Source = {
  name: string;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  hasNextPage: boolean;
};

type Admins = {
  needed: boolean;
  isSuccess: boolean;
  isError: boolean;
  isFetching: boolean;
};

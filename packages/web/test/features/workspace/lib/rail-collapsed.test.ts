// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import { railUtils } from '@/features/workspace/lib/rail-collapsed';

const base = {
  state: { preference: false, openedOn: null },
  pathname: '/projects/p1/flows',
};

describe('railIsOpen', () => {
  it('is open by default', () => {
    expect(railUtils.railIsOpen(base)).toBe(true);
  });

  it('stays open when the Assistant would open, since the rail no longer folds for it', () => {
    expect(railUtils.railIsOpen({ ...base, pathname: '/platform/users' })).toBe(
      true,
    );
  });

  it('stays closed when the user collapsed it', () => {
    const state = { ...base.state, preference: true };
    expect(railUtils.railIsOpen({ ...base, state })).toBe(false);
  });

  it('stays closed on an agent page until the user opens it there', () => {
    const pathname = '/projects/p1/agents/a1';
    expect(railUtils.railIsOpen({ ...base, pathname })).toBe(false);
    expect(
      railUtils.railIsOpen({
        state: { ...base.state, openedOn: pathname },
        pathname,
      }),
    ).toBe(true);
  });
});

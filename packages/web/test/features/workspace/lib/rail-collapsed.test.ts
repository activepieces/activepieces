// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/assistant/use-assistant-available', () => ({
  useAssistantAvailable: () => true,
}));

import { railUtils } from '@/features/workspace/lib/rail-collapsed';

const base = {
  state: { preference: false, openedOn: null, crowdedOverride: null },
  pathname: '/projects/p1/flows',
};

describe('railIsOpen', () => {
  it('is open by default', () => {
    expect(railUtils.railIsOpen(base)).toBe(true);
  });

  it('folds to the icon rail while the Assistant crowds the window', () => {
    expect(railUtils.railIsOpen({ ...base, crowded: true })).toBe(false);
  });

  it('opens while crowded when the user asked for it', () => {
    const state = { ...base.state, crowdedOverride: true };
    expect(railUtils.railIsOpen({ ...base, state, crowded: true })).toBe(true);
  });

  it('goes back to the saved choice once the Assistant stops crowding', () => {
    const state = { ...base.state, crowdedOverride: false };
    expect(railUtils.railIsOpen({ ...base, state, crowded: false })).toBe(true);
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

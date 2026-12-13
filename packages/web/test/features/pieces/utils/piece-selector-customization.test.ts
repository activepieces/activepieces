/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from 'vitest';

import { PieceSelectorTabType } from '@/features/pieces/stores/piece-selector-tabs-provider';
import { pieceSelectorCustomization } from '@/features/pieces/utils/piece-selector-customization';

vi.mock('i18next', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  t: (key: string) => key,
}));

describe('pieceSelectorCustomization.getBuiltinTabs', () => {
  it('lists all five tabs in builder order', () => {
    const tabs = pieceSelectorCustomization.getBuiltinTabs({
      includeAiAndAgents: true,
      includeApprovals: true,
    });
    expect(tabs.map((tab) => [tab.value, tab.name])).toEqual([
      [PieceSelectorTabType.EXPLORE, 'Explore'],
      [PieceSelectorTabType.AI_AND_AGENTS, 'AI & Agents'],
      [PieceSelectorTabType.APPS, 'Apps'],
      [PieceSelectorTabType.UTILITY, 'Utility'],
      [PieceSelectorTabType.APPROVALS, 'Approvals'],
    ]);
    expect(tabs.every((tab) => tab.icon !== null)).toBe(true);
  });

  it('leaves out AI & Agents and Approvals when they are not included', () => {
    const tabs = pieceSelectorCustomization.getBuiltinTabs({
      includeAiAndAgents: false,
      includeApprovals: false,
    });
    expect(tabs.map((tab) => tab.value)).toEqual([
      PieceSelectorTabType.EXPLORE,
      PieceSelectorTabType.APPS,
      PieceSelectorTabType.UTILITY,
    ]);
  });

  it('keeps Approvals without AI & Agents', () => {
    const tabs = pieceSelectorCustomization.getBuiltinTabs({
      includeAiAndAgents: false,
      includeApprovals: true,
    });
    expect(tabs.map((tab) => tab.value)).toEqual([
      PieceSelectorTabType.EXPLORE,
      PieceSelectorTabType.APPS,
      PieceSelectorTabType.UTILITY,
      PieceSelectorTabType.APPROVALS,
    ]);
  });
});
